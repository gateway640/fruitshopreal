"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TicketCheck } from "lucide-react";
import { formatInr } from "@/lib/domain/money";

interface CouponDto {
  label: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  status: "unused" | "used" | "expired" | "disabled";
  expires_at: string;
  used_at: string | null;
}

export default function CouponViewPage() {
  const { token } = useParams<{ token: string }>();
  const [coupon, setCoupon] = useState<CouponDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/customer/coupon?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) setError(json.error ?? "Coupon not found");
        else setCoupon(json);
      })
      .catch(() => setError("Unable to verify coupon right now."));
  }, [token]);

  return (
    <main className="customer-card p-6 text-center">
      <TicketCheck className="mx-auto h-12 w-12 text-watermelon" />
      {error ? (
        <>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-berry-ink">Coupon unavailable</h1>
          <p className="mt-1 text-sm font-semibold text-berry-ink/70">{error}</p>
        </>
      ) : !coupon ? (
        <p className="mt-3 text-sm font-bold text-grape">Checking offer...</p>
      ) : (
        <>
          <span
            className={[
              "mt-2 inline-block rounded-full px-3 py-1 text-xs font-extrabold uppercase",
              coupon.status === "unused" ? "bg-lime/25 text-[#28470F]" : "bg-pos-danger-bg text-pos-danger",
            ].join(" ")}
          >
            {coupon.status === "unused" ? "Valid — Show at counter" : `Already ${coupon.status}`}
          </span>
          <h1 className="mt-3 font-display text-3xl font-extrabold text-berry-ink">{coupon.label}</h1>
          <p className="mt-1 text-sm font-bold text-grape">
            {coupon.discount_type === "percent"
              ? `${coupon.discount_value / 100}% off`
              : `${formatInr(coupon.discount_value)} off`}
            {coupon.min_bill_paise > 0 ? ` · Min bill ${formatInr(coupon.min_bill_paise)}` : ""}
            {coupon.max_discount_paise ? ` · Max ${formatInr(coupon.max_discount_paise)}` : ""}
          </p>
          <p className="mt-2 text-xs font-semibold text-berry-ink/65">
            {coupon.used_at
              ? `Used on ${new Date(coupon.used_at).toLocaleDateString("en-IN")}`
              : `Expires ${new Date(coupon.expires_at).toLocaleDateString("en-IN")}`}
          </p>
        </>
      )}
      <Link
        href="/"
        className="btn-chunky btn-chunky-mango mt-5 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
      >
        Open rewards page
      </Link>
    </main>
  );
}
