"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  mergeSavedCoupons,
  readLocalSavedCoupons,
  subscribeSyncPulse,
  writeLocalSavedCoupons,
} from "@/lib/offline/saved-coupons";
import type { CustomerMilestoneDto, SavedCouponDto } from "@/lib/types/domain";

export interface CustomerRewardDto {
  id: string;
  title: string;
  conditions_text: string;
  discount_type: string;
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  status: "ready" | "used" | "expired" | "revoked";
  expires_at: string;
  used_at?: string | null;
  source_type?: string;
}

export interface CustomerBillSummaryDto {
  id: string;
  bill_number: string;
  business_date: string;
  token_number: number;
  subtotal_paise: number;
  discount_paise: number;
  discount_label_snapshot?: string | null;
  total_paise: number;
  status: string;
  paid_at: string;
}

export interface CustomerReferralDto {
  id: string;
  friend_name: string;
  channel: "scan" | "share";
  status: "joined" | "converted" | "revoked";
  created_at: string;
  converted_at: string | null;
}

export interface CustomerMeResponse {
  authenticated: boolean;
  shop: {
    shop_name: string;
    tagline: string | null;
    logo_url?: string | null;
    sticker_board_size: number;
    default_reward_validity_days?: number;
  };
  customer?: {
    id: string;
    name: string;
    phone: string | null;
    birthday: string | null;
    consent_offers: boolean;
    referral_code: string;
    current_stickers: number;
    completed_boards: number;
    total_net_stickers?: number;
    total_visits: number;
    total_spent_paise: number;
  };
  rewards?: CustomerRewardDto[];
  savedCoupons?: SavedCouponDto[];
  milestones?: CustomerMilestoneDto[];
  bills?: CustomerBillSummaryDto[];
  referrals?: CustomerReferralDto[];
  newestStickerSlot?: number | null;
  latestStickerEventId?: string | null;
  activeCheckIn?: { id: string; status: string; checked_in_at: string; expires_at: string } | null;
}

const DEFAULT_FALLBACK: CustomerMeResponse = {
  authenticated: false,
  shop: {
    shop_name: "Fresh Juice Point",
    tagline: "Pressed fresh every glass",
    logo_url: "/logo.png",
    sticker_board_size: 10,
  },
  savedCoupons: [],
};

const POLL_INTERVAL_MS = 4000;

function stickerSeenStorageKey(customerId: string) {
  return `freshsip_seen_sticker_total_${customerId}`;
}

export function useCustomerMe() {
  const [data, setData] = useState<CustomerMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [justEarnedSticker, setJustEarnedSticker] = useState(false);
  const [animateStickerKey, setAnimateStickerKey] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const load = useCallback(async (opts?: { manual?: boolean }) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (opts?.manual) setRefreshing(true);

    try {
      const res = await fetch("/api/customer/me", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as CustomerMeResponse;
      if (!mountedRef.current) return;

      const localCoupons = readLocalSavedCoupons();
      const mergedCoupons = mergeSavedCoupons(json.savedCoupons ?? [], localCoupons);
      if (mergedCoupons.length > 0) {
        writeLocalSavedCoupons(mergedCoupons);
      }

      if (json.authenticated && json.customer) {
        const boardSize = Math.max(2, json.shop.sticker_board_size || 10);
        const netTotal =
          json.customer.total_net_stickers ??
          json.customer.completed_boards * boardSize + json.customer.current_stickers;
        const key = stickerSeenStorageKey(json.customer.id);
        let prevTotal: number | null = null;
        try {
          const raw = window.localStorage.getItem(key);
          if (raw !== null) prevTotal = Number.parseInt(raw, 10);
        } catch {
          prevTotal = null;
        }

        const earnedNew =
          (prevTotal !== null && Number.isFinite(prevTotal) && netTotal > prevTotal) ||
          (prevTotal === null && Boolean(json.newestStickerSlot));

        if (earnedNew) {
          setJustEarnedSticker(true);
          setAnimateStickerKey(`${json.latestStickerEventId ?? netTotal}-${Date.now()}`);
          setTimeout(() => {
            if (mountedRef.current) setJustEarnedSticker(false);
          }, 5000);
          if (json.latestStickerEventId) {
            fetch("/api/customer/stickers/seen", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ eventId: json.latestStickerEventId }),
            }).catch(() => {});
          }
        }

        try {
          window.localStorage.setItem(key, String(netTotal));
        } catch {
          // ignore
        }
      }

      setData({ ...json, savedCoupons: mergedCoupons });
      setLoadedAtMs(Date.now());
      setFetchError(null);
    } catch {
      if (!mountedRef.current) return;
      setFetchError("Could not refresh right now");
      setData((prev) =>
        prev ?? {
          ...DEFAULT_FALLBACK,
          savedCoupons: readLocalSavedCoupons(),
        }
      );
      setLoadedAtMs(Date.now());
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const kick = window.setTimeout(() => {
      void load();
    }, 0);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, POLL_INTERVAL_MS);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };
    const onOnline = () => void load();
    const unsubPulse = subscribeSyncPulse(() => void load());

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("online", onOnline);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(kick);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("online", onOnline);
      unsubPulse();
    };
  }, [load]);

  const refresh = useCallback(() => load({ manual: true }), [load]);

  return {
    data,
    loading,
    refreshing,
    loadedAtMs,
    fetchError,
    justEarnedSticker,
    animateStickerKey,
    refresh,
  };
}
