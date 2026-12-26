"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";

interface ReferralRow {
  id: string;
  friend_name: string;
  channel: "scan" | "share";
  status: "joined" | "converted" | "revoked";
}

export default function CustomerReferPage() {
  const [auth, setAuth] = useState<boolean | null>(null);
  const [refCode, setRefCode] = useState("");
  const [shopName, setShopName] = useState("FreshSip Juice Bar");
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/customer/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        setAuth(Boolean(json.authenticated));
        setShopName(json.shop?.shop_name ?? "FreshSip Juice Bar");
        setRefCode(json.customer?.referral_code ?? "");
        setReferrals(json.referrals ?? []);
      })
      .catch(() => setAuth(false));
  }, []);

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
      <header>
        <h1 className="font-display text-3xl font-extrabold text-berry-ink">Refer a Friend</h1>
        <p className="text-xs font-bold text-grape">
          Your reward unlocks after your friend&apos;s first paid bill.
        </p>
      </header>

      {auth === false ? (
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
            <div className="rounded-3xl border-2 border-dashed border-mango bg-white p-4">
              <QRCodeSVG value={scanUrl} size={180} fgColor="#2B1B3D" />
            </div>
            <p className="mt-3 text-xs font-bold text-berry-ink/70">
              Let your friend scan from your phone, or send your link:
            </p>
            <p className="mt-1 rounded-full bg-cream-soft px-3 py-1 text-sm font-extrabold tracking-widest text-grape">
              {refCode}
            </p>

            <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-chunky btn-chunky-lime flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl text-xs font-extrabold"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-chunky btn-chunky-mango flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl text-xs font-extrabold"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied!" : "Copy link"}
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
      ) : (
        <div className="customer-card h-64 animate-pulse bg-cream-soft/70" />
      )}
    </main>
  );
}
