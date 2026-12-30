"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Gift, QrCode, RefreshCw, TicketPercent, Trash2, X } from "lucide-react";
import { ColorfulQr } from "@/components/shared/ColorfulQr";
import { formatInr } from "@/lib/domain/money";
import { useCustomerMe } from "@/lib/hooks/useCustomerMe";
import { removeLocalSavedCoupon } from "@/lib/offline/saved-coupons";
import { downloadQrStickerPng } from "@/lib/qr/download-qr-png";
import type { SavedCouponDto } from "@/lib/types/domain";

export default function CustomerRewardsPage() {
  const { data, loading, refreshing, loadedAtMs, refresh } = useCustomerMe();
  const [tab, setTab] = useState<"ready" | "used" | "expired">("ready");
  const [showCoupon, setShowCoupon] = useState<SavedCouponDto | null>(null);

  const auth = data?.authenticated ?? false;
  const rewards = data?.rewards ?? [];
  const savedCoupons = data?.savedCoupons ?? [];
  const nowMs = loadedAtMs || 0;

  const filteredRewards = rewards.filter((r) => {
    const expired =
      r.status === "ready" && nowMs > 0 && new Date(r.expires_at).getTime() < nowMs;
    if (tab === "ready") return r.status === "ready" && !expired;
    if (tab === "used") return r.status === "used";
    return r.status === "expired" || r.status === "revoked" || expired;
  });

  const filteredCoupons = savedCoupons.filter((c) => {
    const expired =
      c.status === "unused" && nowMs > 0 && new Date(c.expires_at).getTime() < nowMs;
    if (tab === "ready") return c.status === "unused" && !expired;
    if (tab === "used") return c.status === "used";
    return c.status === "expired" || c.status === "disabled" || expired;
  });

  const hasAny = filteredRewards.length > 0 || filteredCoupons.length > 0;

  return (
    <main className="flex flex-col gap-4 pb-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-berry-ink">Rewards Box</h1>
          <p className="text-xs font-bold text-grape">Show ready rewards &amp; gift stickers at the counter</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          aria-label="Refresh rewards"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-grape shadow-sm ring-1 ring-berry-ink/10 disabled:opacity-60"
        >
          <RefreshCw className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </header>

      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white p-1.5 shadow-sm">
        {(["ready", "used", "expired"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={[
              "min-h-[44px] rounded-xl text-xs font-extrabold capitalize",
              tab === t ? "bg-mango text-berry-ink" : "text-berry-ink/60",
            ].join(" ")}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="customer-card h-48 animate-pulse bg-cream-soft/70" />
      ) : !auth && savedCoupons.length === 0 ? (
        <section className="customer-card p-6 text-center">
          <Gift className="mx-auto h-10 w-10 text-watermelon" />
          <h2 className="mt-2 font-display text-xl font-bold text-berry-ink">Sign in to view rewards</h2>
          <Link
            href="/join?mode=login"
            className="btn-chunky btn-chunky-mango mt-4 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
          >
            Join or Log in
          </Link>
        </section>
      ) : !hasAny ? (
        <div className="customer-card p-6 text-center text-sm font-bold text-berry-ink/65">
          No {tab} rewards yet.
          {!auth && (
            <Link href="/join?mode=login" className="mt-3 block text-xs font-extrabold text-grape underline">
              Sign in to see your loyalty rewards
            </Link>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredCoupons.map((cpn) => {
            const offerValue =
              cpn.discount_type === "percent"
                ? `${cpn.discount_value / 100}% OFF`
                : `${formatInr(cpn.discount_value)} OFF`;
            return (
              <li
                key={`cpn-${cpn.token}`}
                className={`ticket-notch customer-card border-2 p-4 ${
                  tab === "ready" ? "border-watermelon bg-gradient-to-br from-[#FFF5F7] to-white" : "border-berry-ink/15 opacity-75"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-watermelon/15 px-2.5 py-0.5 text-[11px] font-extrabold text-watermelon">
                      <TicketPercent className="h-3.5 w-3.5" aria-hidden="true" />
                      {tab === "ready" ? "VIP Gift Sticker" : cpn.status}
                    </span>
                    <h2 className="mt-1 font-display text-2xl font-extrabold text-berry-ink">
                      {offerValue}
                    </h2>
                    <p className="text-sm font-bold text-grape">{cpn.label}</p>
                  </div>
                  {tab === "ready" ? (
                    <button
                      type="button"
                      onClick={() => setShowCoupon(cpn)}
                      className="btn-chunky btn-chunky-watermelon inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold"
                    >
                      <QrCode className="h-4 w-4" aria-hidden="true" />
                      Show QR
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove ${cpn.label}`}
                      onClick={async () => {
                        removeLocalSavedCoupon(cpn.token);
                        await fetch(`/api/customer/coupon/claim?token=${encodeURIComponent(cpn.token)}`, {
                          method: "DELETE",
                        }).catch(() => {});
                        await refresh();
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cream text-berry-ink/60 hover:text-pos-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="mt-2 border-t border-dashed border-berry-ink/15 pt-2 text-[11px] font-bold text-berry-ink/60">
                  {cpn.min_bill_paise > 0 ? `Min bill ${formatInr(cpn.min_bill_paise)} · ` : ""}
                  {cpn.max_discount_paise ? `Max ${formatInr(cpn.max_discount_paise)} · ` : ""}
                  {(cpn.max_uses ?? 1) > 1
                    ? `${Math.max(0, (cpn.max_uses ?? 1) - (cpn.used_count ?? 0))} of ${cpn.max_uses} uses left · `
                    : ""}
                  {cpn.used_at && (cpn.max_uses ?? 1) <= 1
                    ? `Used ${new Date(cpn.used_at).toLocaleDateString("en-IN")}`
                    : `Valid until ${new Date(cpn.expires_at).toLocaleDateString("en-IN")}`}
                </p>
              </li>
            );
          })}

          {filteredRewards.map((rew) => (
            <li
              key={rew.id}
              className={`ticket-notch customer-card border-2 p-4 ${
                tab === "ready" ? "border-mango" : "border-berry-ink/15 opacity-75"
              }`}
            >
              <span className="inline-block rounded-full bg-cream-soft px-2.5 py-0.5 text-[11px] font-extrabold capitalize text-grape">
                {tab === "ready" ? "Ready to use" : rew.status}
              </span>
              <h2 className="mt-1 font-display text-xl font-extrabold text-berry-ink">
                {rew.title}
              </h2>
              <p className="text-xs font-semibold text-berry-ink/75">{rew.conditions_text}</p>
              <p className="mt-2 border-t border-dashed border-berry-ink/15 pt-2 text-[11px] font-bold text-berry-ink/60">
                Valid until {new Date(rew.expires_at).toLocaleDateString("en-IN")} · One best offer per bill
              </p>
            </li>
          ))}
        </ul>
      )}

      {showCoupon && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-berry-ink/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowCoupon(null)}
        >
          <div
            className="w-full max-w-xs rounded-[28px] bg-white p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-watermelon/15 px-3 py-1 text-xs font-extrabold text-watermelon">
                {showCoupon.discount_type === "percent"
                  ? `${showCoupon.discount_value / 100}% OFF`
                  : `${formatInr(showCoupon.discount_value)} OFF`}
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowCoupon(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-cream text-berry-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <h2 className="mt-2 font-display text-xl font-extrabold text-berry-ink">
              {showCoupon.label}
            </h2>
            <div className="mx-auto my-3 w-fit">
              <ColorfulQr
                svgId="reward-modal-qr"
                value={
                  typeof window !== "undefined"
                    ? `${window.location.origin}/c/${showCoupon.token}`
                    : showCoupon.token
                }
                theme="gift"
                size={132}
                logoSrc={data?.shop.logo_url}
              />
            </div>
            <p className="text-xs font-bold text-grape">Show this QR to the counter while billing</p>
            <button
              type="button"
              onClick={() =>
                void downloadQrStickerPng({
                  svgId: "reward-modal-qr",
                  filename: `gift-${showCoupon.label}-${showCoupon.token.slice(0, 8)}.png`,
                  theme: "gift",
                  shopName: data?.shop.shop_name ?? "Sip n Smile",
                  tagline: data?.shop.tagline ?? "Pressed fresh every glass",
                  logoUrl: data?.shop.logo_url,
                  badgeText:
                    showCoupon.discount_type === "percent"
                      ? `${showCoupon.discount_value / 100}% OFF`
                      : `${formatInr(showCoupon.discount_value)} OFF`,
                  subtitle: showCoupon.label,
                  footerTitle: "ONE-TIME GIFT QR · SHOW AT COUNTER",
                  footerSubtitle: `Valid till ${new Date(showCoupon.expires_at).toLocaleDateString("en-IN")}`,
                  codeText: showCoupon.token,
                })
              }
              className="btn-chunky btn-chunky-mango mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl text-xs font-extrabold"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download Colorful QR
            </button>
            <p className="mt-2 font-mono text-[10px] text-berry-ink/50 break-all">{showCoupon.token}</p>
          </div>
        </div>
      )}
    </main>
  );
}
