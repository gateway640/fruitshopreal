import "server-only";
import { cookies } from "next/headers";
import { hashOpaqueToken } from "@/lib/auth/customer-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { SavedCouponDto } from "@/lib/types/domain";

export const SAVED_COUPONS_COOKIE = "fs_saved_coupons";
const MAX_COOKIE_TOKENS = 15;

export async function readSavedCouponTokensCookie(): Promise<string[]> {
  try {
    const store = await cookies();
    const raw = store.get(SAVED_COUPONS_COOKIE)?.value;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is string => typeof t === "string" && t.length >= 6 && t.length <= 128)
      .slice(0, MAX_COOKIE_TOKENS);
  } catch {
    return [];
  }
}

export async function writeSavedCouponTokensCookie(tokens: readonly string[]): Promise<void> {
  const unique = [...new Set(tokens.map((t) => t.trim()).filter(Boolean))].slice(0, MAX_COOKIE_TOKENS);
  const store = await cookies();
  store.set(SAVED_COUPONS_COOKIE, JSON.stringify(unique), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(Date.now() + 90 * 86400000),
  });
}

export function normalizeCouponStatus(
  status: string,
  expiresAt: string,
  nowMs: number = Date.now()
): SavedCouponDto["status"] {
  if (status === "unused" && new Date(expiresAt).getTime() < nowMs) return "expired";
  if (status === "used" || status === "expired" || status === "disabled") return status;
  return "unused";
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    Boolean(err.message?.includes("claimed_by_customer_id")) ||
    Boolean(err.message?.includes("schema cache"))
  );
}

export async function enrichCouponsUsage<
  T extends { id: string; batch_id?: string | null; status: string; max_uses?: number; used_count?: number },
>(coupons: readonly T[]): Promise<Map<string, { max_uses: number; used_count: number }>> {
  const result = new Map<string, { max_uses: number; used_count: number }>();
  if (coupons.length === 0) return result;
  const admin = createSupabaseAdminClient();
  const batchIds = [
    ...new Set(coupons.map((c) => c.batch_id).filter((id): id is string => typeof id === "string")),
  ];
  const ids = coupons.map((c) => c.id);
  const [{ data: batches }, { data: paidBills }] = await Promise.all([
    batchIds.length
      ? admin.from("coupon_batches").select("id, quantity").in("id", batchIds)
      : Promise.resolve({ data: [] as Array<{ id: string; quantity: number }> }),
    admin.from("bills").select("applied_coupon_id").in("applied_coupon_id", ids).eq("status", "paid"),
  ]);
  const qtyByBatch = new Map((batches ?? []).map((b) => [b.id, Math.max(1, Number(b.quantity || 1))]));
  const countByCoupon = new Map<string, number>();
  for (const b of paidBills ?? []) {
    if (!b.applied_coupon_id) continue;
    countByCoupon.set(b.applied_coupon_id, (countByCoupon.get(b.applied_coupon_id) ?? 0) + 1);
  }
  for (const c of coupons) {
    const batchQty = typeof c.batch_id === "string" ? qtyByBatch.get(c.batch_id) ?? 1 : 1;
    const maxUses = Math.max(1, Number(c.max_uses ?? batchQty ?? 1));
    const usedCount = Math.max(
      countByCoupon.get(c.id) ?? 0,
      Number(c.used_count ?? (c.status === "used" ? maxUses : 0))
    );
    result.set(c.id, { max_uses: maxUses, used_count: usedCount });
  }
  return result;
}

/**
 * Persists a validated coupon token to the customer's account when the DB migration
 * (`claimed_by_customer_id`) is present. Allows multiple customers to save shared
 * multi-use Gift QRs (`max_uses > 1`)!
 */
export async function tryBindCouponToCustomerInDb(params: {
  couponId: string;
  customerId: string;
  maxUses?: number;
}): Promise<{ ok: boolean; conflict?: boolean; migrated: boolean }> {
  // For shared multi-use QR codes, skip exclusive single-owner binding so all N people can save it
  if ((params.maxUses ?? 1) > 1) {
    return { ok: true, migrated: true };
  }
  const admin = createSupabaseAdminClient();
  const { data: existing, error: readErr } = await admin
    .from("coupons")
    .select("id, status, expires_at, claimed_by_customer_id")
    .eq("id", params.couponId)
    .maybeSingle();

  if (readErr) {
    if (isMissingColumnError(readErr)) return { ok: true, migrated: false };
    return { ok: false, migrated: true };
  }
  if (!existing) return { ok: false, migrated: true };

  const row = existing as { claimed_by_customer_id?: string | null };
  if (row.claimed_by_customer_id && row.claimed_by_customer_id !== params.customerId) {
    return { ok: false, conflict: true, migrated: true };
  }

  if (row.claimed_by_customer_id === params.customerId) {
    return { ok: true, migrated: true };
  }

  const { error: updErr } = await admin
    .from("coupons")
    .update({
      claimed_by_customer_id: params.customerId,
      claimed_at: new Date().toISOString(),
    } as never)
    .eq("id", params.couponId);

  if (updErr) {
    if (isMissingColumnError(updErr)) return { ok: true, migrated: false };
    return { ok: false, migrated: true };
  }
  return { ok: true, migrated: true };
}

/**
 * Loads all saved/claimed coupons for a customer by combining DB `claimed_by_customer_id`
 * rows (when migration exists) with tokens saved in the browser's `fs_saved_coupons` cookie.
 */
export async function loadSavedCouponsForCustomer(customerId: string | null): Promise<SavedCouponDto[]> {
  const admin = createSupabaseAdminClient();
  const byToken = new Map<string, SavedCouponDto>();
  const nowMs = Date.now();

  if (customerId) {
    const { data, error } = await admin
      .from("coupons")
      .select(
        "id, token, label, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at, claimed_at"
      )
      .eq("claimed_by_customer_id" as never, customerId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (!error && Array.isArray(data)) {
      for (const raw of data) {
        const c = raw as {
          id: string;
          token: string;
          label: string;
          discount_type: "percent" | "flat";
          discount_value: number;
          min_bill_paise: number;
          max_discount_paise: number | null;
          status: string;
          expires_at: string;
          used_at: string | null;
          claimed_at?: string | null;
        };
        byToken.set(c.token, {
          id: c.id,
          token: c.token,
          label: c.label,
          discount_type: c.discount_type,
          discount_value: Number(c.discount_value),
          min_bill_paise: Number(c.min_bill_paise),
          max_discount_paise: c.max_discount_paise != null ? Number(c.max_discount_paise) : null,
          status: normalizeCouponStatus(c.status, c.expires_at, nowMs),
          expires_at: c.expires_at,
          used_at: c.used_at,
          saved_at: c.claimed_at ?? undefined,
        });
      }
    }
  }

  const cookieTokens = await readSavedCouponTokensCookie();
  const missingTokens = cookieTokens.filter((t) => !byToken.has(t));
  if (missingTokens.length > 0) {
    const hashes = missingTokens.map((t) => hashOpaqueToken(t));
    const { data } = await admin
      .from("coupons")
      .select("id, batch_id, token, label, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at")
      .in("token_hash", hashes);

    const usageMap = await enrichCouponsUsage(data ?? []);
    for (const c of data ?? []) {
      const usage = usageMap.get(c.id) ?? { max_uses: 1, used_count: c.status === "used" ? 1 : 0 };
      const baseStatus = normalizeCouponStatus(c.status, c.expires_at, nowMs);
      const effectiveStatus =
        baseStatus === "unused" && usage.used_count >= usage.max_uses ? "used" : baseStatus;
      byToken.set(c.token, {
        id: c.id,
        token: c.token,
        label: c.label,
        discount_type: c.discount_type as "percent" | "flat",
        discount_value: Number(c.discount_value),
        min_bill_paise: Number(c.min_bill_paise),
        max_discount_paise: c.max_discount_paise != null ? Number(c.max_discount_paise) : null,
        status: effectiveStatus,
        expires_at: c.expires_at,
        used_at: c.used_at,
        max_uses: usage.max_uses,
        used_count: usage.used_count,
      });
    }
  }

  return [...byToken.values()];
}

export async function claimCookieCouponsForCustomer(customerId: string): Promise<void> {
  try {
    const tokens = await readSavedCouponTokensCookie();
    if (tokens.length === 0) return;
    const admin = createSupabaseAdminClient();
    const hashes = tokens.map((t) => hashOpaqueToken(t));
    const { data } = await admin
      .from("coupons")
      .select("id, status, expires_at")
      .in("token_hash", hashes);
    for (const c of data ?? []) {
      if (normalizeCouponStatus(c.status, c.expires_at) === "unused") {
        await tryBindCouponToCustomerInDb({ couponId: c.id, customerId });
      }
    }
  } catch {
    // Non-fatal during login/register
  }
}
