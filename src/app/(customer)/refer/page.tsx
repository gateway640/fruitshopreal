"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, MessageCircle, RefreshCw, Share2 } from "lucide-react";
import { ColorfulQr } from "@/components/shared/ColorfulQr";
import { useCustomerMe } from "@/lib/hooks/useCustomerMe";
import { downloadQrStickerPng } from "@/lib/qr/download-qr-png";

export default function CustomerReferPage() {
  const { data, loading, refreshing, refresh } = useCustomerMe();
  const [copied, setCopied] = useState(false);

  const auth = data?.authenticated ?? false;
  const shopName = data?.shop.shop_name ?? "Fresh Juice Point";
  const refCode = data?.customer?.referral_code ?? "";
  const referrals = data?.referrals ?? [];

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const scanUrl = `${origin}/join?ref=${encodeURIComponent(refCode)}&src=scan`;
  const shareUrl = `${origin}/join?ref=${encodeURIComponent(refCode)}&src=share`;
  const waShareHref = `https://wa.me/?text=${encodeURIComponent(
    `Join ${shopName} and unlock a welcome reward! Use my invite link: ${shareUrl}`
  )}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  return (
    <main className="flex flex-col gap-4 pb-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-berry-ink">Refer a Friend</h1>
          <p className="text-xs font-bold text-grape">
            Your reward unlocks after your friend&apos;s first paid bill.
          </p>
        </div>
        {auth && (
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Refresh referrals"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-grape shadow-sm ring-1 ring-berry-ink/10 disabled:opacity-60"
          >
            <RefreshCw className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        )}
      </header>

      {loading ? (
        <div className="customer-card h-64 animate-pulse bg-cream-soft/70" />
      ) : !auth ? (
        <section className="customer-card p-6 text-center">
          <Share2 className="mx-auto h-10 w-10 text-grape" />
          <p className="mt-2 font-display text-xl font-bold text-berry-ink">Sign in to share your QR</p>
          <Link
            href="/join?mode=login"
            className="btn-chunky btn-chunky-grape mt-4 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
          >
            Join or Log in
          </Link>
        </section>
      ) : refCode ? (
        <>
          <section className="customer-card flex flex-col items-center p-5 text-center">
            <ColorfulQr
              svgId="customer-refer-qr"
              value={scanUrl}
              theme="referral"
              size={136}
              logoSrc={data?.shop.logo_url}
            />
            <p className="mt-3 text-xs font-bold text-berry-ink/70">
              Let your friend scan from your phone, or save/send your link:
            </p>
            <p className="mt-1 rounded-full bg-cream-soft px-3 py-1 text-sm font-extrabold tracking-widest text-grape">
              {refCode}
            </p>

            <div className="mt-4 grid w-full grid-cols-3 gap-2">
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-chunky btn-chunky-lime flex min-h-[48px] items-center justify-center gap-1 rounded-2xl text-xs font-extrabold"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                WA
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-chunky btn-chunky-mango flex min-h-[48px] items-center justify-center gap-1 rounded-2xl text-xs font-extrabold"
              >
                {copied ? <Check className="h-4 w-4 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() =>
                  void downloadQrStickerPng({
                    svgId: "customer-refer-qr",
                    filename: `fresh-juice-point-invite-${refCode}.png`,
                    theme: "referral",
                    shopName,
                    tagline: data?.shop.tagline ?? "Pressed fresh every glass",
                    logoUrl: data?.shop.logo_url,
                    badgeText: "FRIEND INVITE REWARD",
                    subtitle: `Code: ${refCode}`,
                    footerTitle: "SCAN TO JOIN & EARN",
                    footerSubtitle: "Unlock your welcome reward on first visit",
                  })
                }
                className="btn-chunky btn-chunky-grape flex min-h-[48px] items-center justify-center gap-1 rounded-2xl text-xs font-extrabold"
              >
                <Download className="h-4 w-4 shrink-0" />
                Save
              </button>
            </div>
          </section>

          <section className="customer-card p-4">
            <h2 className="font-display text-lg font-bold text-berry-ink">Invited Friends</h2>
            {referrals.length === 0 ? (
              <p className="mt-2 text-xs font-semibold text-berry-ink/60">
                No friends joined yet. Share your QR to start earning!
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-berry-ink/10">
                {referrals.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-bold text-berry-ink">{r.friend_name}</span>
                    <span
                      className={[
                        "rounded-full px-2.5 py-0.5 text-[11px] font-extrabold",
                        r.status === "converted"
                          ? "bg-lime/25 text-[#28470F]"
                          : "bg-cream-soft text-grape",
                      ].join(" ")}
                    >
                      {r.status === "converted" ? "Visited, reward earned" : "Joined"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
