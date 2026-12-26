import type { SavedCouponDto } from "@/lib/types/domain";

const SAVED_COUPONS_KEY = "freshsip_saved_coupons_v1";
export const SYNC_CHANNEL_NAME = "freshsip-sync";

/**
 * Extracts a clean opaque QR token (`cpn_...` or `card_...`) from raw scanner text
 * whether it is a full URL (with query/hash/trailing slash), a relative path, or the bare token.
 */
export function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const cIdx = parts.indexOf("c");
      if (cIdx >= 0 && parts[cIdx + 1]) {
        return decodeURIComponent(parts[cIdx + 1]!).trim();
      }
      if (parts.length > 0) {
        return decodeURIComponent(parts[parts.length - 1]!).trim();
      }
    }
  } catch {
    // Fall back to string splitting below
  }

  if (trimmed.includes("/c/")) {
    const tail = trimmed.split("/c/").pop() ?? trimmed;
    return tail.split(/[?#]/)[0]?.replace(/\/+$/, "").trim() ?? "";
  }

  return trimmed.split(/[?#]/)[0]?.replace(/\/+$/, "").trim() ?? "";
}

export function readLocalSavedCoupons(): SavedCouponDto[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_COUPONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCouponDto[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalSavedCoupons(coupons: SavedCouponDto[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_COUPONS_KEY, JSON.stringify(coupons.slice(0, 20)));
  } catch {
    // ignore quota errors
  }
}

export function upsertLocalSavedCoupon(coupon: SavedCouponDto): SavedCouponDto[] {
  const existing = readLocalSavedCoupons();
  const next = [
    { ...coupon, saved_at: coupon.saved_at ?? new Date().toISOString() },
    ...existing.filter((c) => c.token !== coupon.token),
  ].slice(0, 20);
  writeLocalSavedCoupons(next);
  return next;
}

export function removeLocalSavedCoupon(token: string): SavedCouponDto[] {
  const next = readLocalSavedCoupons().filter((c) => c.token !== token);
  writeLocalSavedCoupons(next);
  return next;
}

export function mergeSavedCoupons(
  serverCoupons: readonly SavedCouponDto[],
  localCoupons: readonly SavedCouponDto[]
): SavedCouponDto[] {
  const byToken = new Map<string, SavedCouponDto>();
  for (const c of localCoupons) {
    if (c?.token) byToken.set(c.token, c);
  }
  for (const c of serverCoupons) {
    if (!c?.token) continue;
    const prev = byToken.get(c.token);
    byToken.set(c.token, {
      ...prev,
      ...c,
      saved_at: c.saved_at ?? prev?.saved_at,
    });
  }
  return [...byToken.values()].sort((a, b) =>
    (b.saved_at ?? b.expires_at).localeCompare(a.saved_at ?? a.expires_at)
  );
}

export function broadcastSyncPulse(reason = "update"): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.postMessage({ reason, at: Date.now() });
    ch.close();
  } catch {
    // ignore restricted contexts
  }
}

export function subscribeSyncPulse(onPulse: () => void): () => void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return () => {};
  }
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.onmessage = () => onPulse();
    return () => ch.close();
  } catch {
    return () => {};
  }
}
