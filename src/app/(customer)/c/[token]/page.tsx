"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, Download, Gift, RefreshCw, TicketCheck } from "lucide-react";
import { ColorfulQr } from "@/components/shared/ColorfulQr";
import { formatInr } from "@/lib/domain/money";
import {
  broadcastSyncPulse,
  extractQrToken,
  upsertLocalSavedCoupon,
} from "@/lib/offline/saved-coupons";
import { downloadQrStickerPng } from "@/lib/qr/download-qr-png";
import type { SavedCouponDto } from "@/lib/types/domain";

export default function CouponViewPage() {
  const params = useParams<{ token: string }>();
  const token = extractQrToken(decodeURIComponent(params.token ?? ""));

  const [coupon, setCoupon] = useState<SavedCouponDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savedState, setSavedState] = useState<"saving" | "saved" | "linked" | "error">("saving");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const loadAndClaim = useCallback(async () => {
    if (!token) {
      setError("Invalid coupon QR code.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/customer/coupon?token=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Coupon not found.");
        setCoupon(null);
        return;
      }

      const loaded: SavedCouponDto = {
        id: json.id,
        token: json.token ?? token,
        label: json.label,
        discount_type: json.discount_type,
        discount_value: Number(json.discount_value),
        min_bill_paise: Number(json.min_bill_paise ?? 0),
        max_discount_paise: json.max_discount_paise != null ? Number(json.max_discount_paise) : null,
        status: json.status,
        expires_at: json.expires_at,
        used_at: json.used_at ?? null,
        max_uses: json.max_uses != null ? Number(json.max_uses) : 1,
        used_count: json.used_count != null ? Number(json.used_count) : 0,
      };
      setCoupon(loaded);

      if (loaded.status === "unused") {
        // Save immediately on client so it appears on Home & Rewards dashboard even offline later
        upsertLocalSavedCoupon(loaded);
        setSavedState("saving");
        try {
          const claimRes = await fetch("/api/customer/coupon/claim", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: loaded.token }),
          });
          const claimJson = await claimRes.json().catch(() => ({}));
          if (claimRes.ok) {
            if (claimJson.coupon) upsertLocalSavedCoupon(claimJson.coupon);
            setSavedState(claimJson.linkedToAccount ? "linked" : "saved");
            setSaveMessage(
              claimJson.linkedToAccount
                ? "Added to your account & dashboard!"
                : "Added to your dashboard on this phone!"
            );
            broadcastSyncPulse("coupon_claimed");
          } else if (claimRes.status === 409) {
            setSavedState("error");
            setSaveMessage(claimJson.error ?? "Could not add this coupon.");
          } else {
            setSavedState("saved");
            setSaveMessage("Saved on this phone! Show it at the counter.");
            broadcastSyncPulse("coupon_claimed");
          }
        } catch {
          setSavedState("saved");
          setSaveMessage("Saved on this phone! Show it at the counter.");
          broadcastSyncPulse("coupon_claimed");
        }
      } else {
        setSavedState("error");
        setSaveMessage(null);
      }
    } catch {
      setError("Unable to verify coupon right now. Check your internet connection and tap Retry.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAndClaim();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAndClaim]);

  const offerBadge = coupon
    ? coupon.discount_type === "percent"
      ? `${coupon.discount_value / 100}% OFF`
      : `${formatInr(coupon.discount_value)} OFF`
    : "";

  return (
    <main className="customer-card p-6 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-mango/25 text-watermelon">
        {coupon?.status === "unused" ? (
          <Gift className="h-8 w-8" aria-hidden="true" />
        ) : (
          <TicketCheck className="h-8 w-8" aria-hidden="true" />
        )}
      </div>

      {loading ? (
        <p className="mt-4 text-sm font-bold text-grape">Checking your gift sticker...</p>
      ) : error ? (
        <>
          <h1 className="mt-3 font-display text-2xl font-extrabold text-berry-ink">
            Coupon unavailable
          </h1>
          <p className="mt-1.5 text-sm font-semibold text-berry-ink/75">{error}</p>
          <button
            type="button"
            onClick={() => void loadAndClaim()}
            className="btn-chunky btn-chunky-lime mt-4 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-6 text-sm font-extrabold"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </>
      ) : coupon ? (
        <>
          <span
            className={[
              "mt-3 inline-block rounded-full px-3 py-1 text-xs font-extrabold uppercase",
              coupon.status === "unused"
                ? "bg-lime/25 text-[#28470F]"
                : "bg-pos-danger-bg text-pos-danger",
            ].join(" ")}
          >
            {coupon.status === "unused" ? "Valid Gift Sticker" : `Already ${coupon.status}`}
          </span>

          <h1 className="mt-3 font-display text-4xl font-extrabold text-watermelon">{offerBadge}</h1>
          <p className="mt-1 font-display text-xl font-bold text-berry-ink">{coupon.label}</p>

          <p className="mt-1 text-xs font-bold text-grape">
            {coupon.min_bill_paise > 0 ? `Min bill ${formatInr(coupon.min_bill_paise)} · ` : ""}
            {coupon.max_discount_paise ? `Max discount ${formatInr(coupon.max_discount_paise)} · ` : ""}
            {(coupon.max_uses ?? 1) > 1
              ? `${Math.max(0, (coupon.max_uses ?? 1) - (coupon.used_count ?? 0))} of ${coupon.max_uses} uses left`
              : "One-time offer"}
          </p>

          {coupon.status === "unused" && (
            <>
              <div className="mx-auto my-4 flex flex-col items-center gap-2.5">
                <ColorfulQr
                  svgId="claimed-coupon-qr"
                  value={
                    typeof window !== "undefined"
                      ? `${window.location.origin}/c/${coupon.token}`
                      : coupon.token
                  }
                  theme="gift"
                  size={128}
                />
                <button
                  type="button"
                  onClick={() =>
                    void downloadQrStickerPng({
                      svgId: "claimed-coupon-qr",
                      filename: `gift-${coupon.label}-${coupon.token.slice(0, 8)}.png`,
                      theme: "gift",
                      shopName: "Sip n Smile",
                      tagline: "Pressed fresh every glass",
                      badgeText: offerBadge,
                      subtitle: coupon.label,
                      footerTitle:
                        (coupon.max_uses ?? 1) > 1
                          ? `${Math.max(0, (coupon.max_uses ?? 1) - (coupon.used_count ?? 0))} OF ${coupon.max_uses} LEFT · SHOW AT COUNTER`
                          : "ONE-TIME GIFT QR · SHOW AT COUNTER",
                      footerSubtitle: `Valid till ${new Date(coupon.expires_at).toLocaleDateString("en-IN")}`,
                      codeText: coupon.token,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-cream-soft px-4 text-xs font-extrabold text-berry-ink ring-1 ring-mango/60"
                >
                  <Download className="h-3.5 w-3.5 text-watermelon" />
                  Save colorful QR
                </button>
              </div>

              {saveMessage && (
                <p
                  className={[
                    "mx-auto flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-extrabold",
                    savedState === "error"
                      ? "bg-pos-danger-bg text-pos-danger"
                      : "bg-lime/20 text-[#28470F]",
                  ].join(" ")}
                >
                  {savedState !== "error" && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  {saveMessage}
                </p>
              )}
            </>
          )}

          <p className="mt-3 text-xs font-semibold text-berry-ink/65">
            {coupon.used_at
              ? `Used on ${new Date(coupon.used_at).toLocaleDateString("en-IN")}`
              : `Valid until ${new Date(coupon.expires_at).toLocaleDateString("en-IN")} · Marked used only after paid bill`}
          </p>
        </>
      ) : null}

      <div className="mt-5 flex flex-col gap-2.5">
        <Link
          href="/rewards"
          className="btn-chunky btn-chunky-mango flex min-h-[50px] items-center justify-center rounded-2xl text-sm font-extrabold"
        >
          View in my Rewards Dashboard
        </Link>
        <Link
          href="/"
          className="flex min-h-[46px] items-center justify-center rounded-2xl bg-cream text-sm font-extrabold text-berry-ink ring-1 ring-berry-ink/10"
        >
          Go to Home &amp; Sticker Board
        </Link>
        {coupon?.status === "unused" && savedState !== "linked" && (
          <Link
            href="/join?mode=login"
            className="text-xs font-extrabold text-grape underline"
          >
            Sign in or join to link this gift sticker to your account
          </Link>
        )}
      </div>
    </main>
  );
}
