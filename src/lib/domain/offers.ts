import { applyPercentBps, type Paise } from "./money";
import type { DiscountType, OfferType } from "@/lib/types/domain";

export interface CartItemForOffer {
  menuItemId: string;
  unitBasePricePaise: Paise; // base size price (excludes optional paid add-ons for free juice)
  unitTotalPricePaise: Paise; // includes add-ons
  quantity: number;
}

export interface RewardCandidate {
  id: string;
  title: string;
  discountType: DiscountType;
  discountValue: number;
  minBillPaise: Paise;
  maxDiscountPaise: Paise | null;
  eligibleMenuItemIds: string[] | null;
  status: "ready" | "used" | "expired" | "revoked";
  expiresAt: string;
}

export interface OfferRuleCandidate {
  id: string;
  name: string;
  offerType: OfferType;
  discountType: DiscountType;
  discountValue: number;
  minBillPaise: Paise;
  maxDiscountPaise: Paise | null;
  eligibleMenuItemIds: string[] | null;
  birthdayDaysBefore: number;
  birthdayDaysAfter: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface CouponCandidate {
  id: string;
  label: string;
  discountType: "percent" | "flat";
  discountValue: number;
  minBillPaise: Paise;
  maxDiscountPaise: Paise | null;
  status: "unused" | "used" | "expired" | "disabled";
  expiresAt: string;
}

export interface EvaluatedDiscount {
  sourceType: "reward" | "offer_rule" | "coupon";
  sourceId: string;
  label: string;
  discountPaise: Paise;
}

function isWithinBirthdayWindow(
  birthday: string | null | undefined,
  now: Date,
  daysBefore: number,
  daysAfter: number
): boolean {
  if (!birthday) return false;
  const parts = birthday.split("-");
  const month = Number.parseInt(parts[1] ?? "0", 10);
  const day = Number.parseInt(parts[2] ?? "0", 10);
  if (!month || !day) return false;

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (const offsetYear of [-1, 0, 1]) {
    const targetUtc = Date.UTC(now.getUTCFullYear() + offsetYear, month - 1, day);
    const diffDays = Math.round((todayUtc - targetUtc) / 86400000);
    if (diffDays >= -daysBefore && diffDays <= daysAfter) {
      return true;
    }
  }
  return false;
}

function computeDiscountValue(params: {
  discountType: DiscountType;
  discountValue: number;
  maxDiscountPaise: Paise | null;
  subtotalPaise: Paise;
  eligibleMenuItemIds: string[] | null;
  items: readonly CartItemForOffer[];
}): Paise {
  const { discountType, discountValue, maxDiscountPaise, subtotalPaise, eligibleMenuItemIds, items } =
    params;

  if (subtotalPaise <= 0) return 0;

  if (discountType === "percent") {
    return applyPercentBps(subtotalPaise, discountValue, maxDiscountPaise);
  }

  if (discountType === "flat") {
    const capped = maxDiscountPaise != null && maxDiscountPaise > 0
      ? Math.min(discountValue, maxDiscountPaise)
      : discountValue;
    return Math.min(Math.max(0, capped), subtotalPaise);
  }

  // free_item: one unit of the lowest-priced eligible item (base size price), capped at maxDiscountPaise
  const eligibleUnits = items.filter((item) =>
    !eligibleMenuItemIds || eligibleMenuItemIds.length === 0
      ? true
      : eligibleMenuItemIds.includes(item.menuItemId)
  );
  if (eligibleUnits.length === 0) return 0;
  const cheapestBase = Math.min(...eligibleUnits.map((i) => i.unitBasePricePaise));
  const capped = maxDiscountPaise != null && maxDiscountPaise > 0
    ? Math.min(cheapestBase, maxDiscountPaise)
    : cheapestBase;
  return Math.min(Math.max(0, capped), subtotalPaise);
}

/**
 * Evaluates all eligible single-discount candidates (one discount per bill).
 * Sorts highest discount first so UI auto-preselects the best offer for the customer,
 * leaving unused personal rewards safely saved.
 */
export function evaluateOffers(params: {
  items: readonly CartItemForOffer[];
  subtotalPaise: Paise;
  customerBirthday?: string | null;
  rewards: readonly RewardCandidate[];
  offerRules: readonly OfferRuleCandidate[];
  appliedCoupon?: CouponCandidate | null;
  now?: Date;
}): { candidates: EvaluatedDiscount[]; best: EvaluatedDiscount | null } {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const candidates: EvaluatedDiscount[] = [];

  // 1. Personal saved rewards
  for (const reward of params.rewards) {
    if (reward.status !== "ready") continue;
    if (new Date(reward.expiresAt).getTime() < nowMs) continue;
    if (params.subtotalPaise < reward.minBillPaise) continue;

    const value = computeDiscountValue({
      discountType: reward.discountType,
      discountValue: reward.discountValue,
      maxDiscountPaise: reward.maxDiscountPaise,
      subtotalPaise: params.subtotalPaise,
      eligibleMenuItemIds: reward.eligibleMenuItemIds,
      items: params.items,
    });
    if (value > 0) {
      candidates.push({
        sourceType: "reward",
        sourceId: reward.id,
        label: reward.title,
        discountPaise: value,
      });
    }
  }

  // 2. Automatic offer rules (bill_amount, custom, birthday)
  for (const rule of params.offerRules) {
    if (!rule.isActive) continue;
    if (rule.offerType !== "bill_amount" && rule.offerType !== "custom" && rule.offerType !== "birthday") {
      continue;
    }
    if (rule.startsAt && new Date(rule.startsAt).getTime() > nowMs) continue;
    if (rule.endsAt && new Date(rule.endsAt).getTime() < nowMs) continue;
    if (params.subtotalPaise < rule.minBillPaise) continue;

    if (
      rule.offerType === "birthday" &&
      !isWithinBirthdayWindow(
        params.customerBirthday,
        now,
        rule.birthdayDaysBefore,
        rule.birthdayDaysAfter
      )
    ) {
      continue;
    }

    const value = computeDiscountValue({
      discountType: rule.discountType,
      discountValue: rule.discountValue,
      maxDiscountPaise: rule.maxDiscountPaise,
      subtotalPaise: params.subtotalPaise,
      eligibleMenuItemIds: rule.eligibleMenuItemIds,
      items: params.items,
    });
    if (value > 0) {
      candidates.push({
        sourceType: "offer_rule",
        sourceId: rule.id,
        label: rule.name,
        discountPaise: value,
      });
    }
  }

  // 3. One-time scanned coupon
  if (params.appliedCoupon) {
    const coupon = params.appliedCoupon;
    if (
      coupon.status === "unused" &&
      new Date(coupon.expiresAt).getTime() >= nowMs &&
      params.subtotalPaise >= coupon.minBillPaise
    ) {
      const value = computeDiscountValue({
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maxDiscountPaise: coupon.maxDiscountPaise,
        subtotalPaise: params.subtotalPaise,
        eligibleMenuItemIds: null,
        items: params.items,
      });
      if (value > 0) {
        candidates.push({
          sourceType: "coupon",
          sourceId: coupon.id,
          label: coupon.label,
          discountPaise: value,
        });
      }
    }
  }

  // Sort highest discount first; tie-break: offer_rule (preserves personal reward!) > coupon > reward
  const tieOrder: Record<EvaluatedDiscount["sourceType"], number> = {
    offer_rule: 0,
    coupon: 1,
    reward: 2,
  };
  candidates.sort(
    (a, b) => b.discountPaise - a.discountPaise || tieOrder[a.sourceType] - tieOrder[b.sourceType]
  );

  return {
    candidates,
    best: candidates[0] ?? null,
  };
}

export interface ManualDiscountInput {
  mode: "percent" | "flat";
  value: number;
}

/**
 * Computes a counter-applied manual discount (percentage or flat ₹ amount),
 * strictly clamped so it never goes negative or exceeds the bill subtotal.
 */
export function computeManualDiscount(params: {
  subtotalPaise: Paise;
  manual: ManualDiscountInput;
}): { label: string; discountPaise: Paise } {
  const { subtotalPaise, manual } = params;
  if (subtotalPaise <= 0 || !Number.isFinite(manual.value) || manual.value <= 0) {
    return { label: "Manual Discount", discountPaise: 0 };
  }
  if (manual.mode === "percent") {
    const pct = Math.min(100, Math.max(0, manual.value));
    const bps = Math.round(pct * 100);
    const label = `${Number.isInteger(pct) ? pct : pct.toFixed(1)}% Discount`;
    return {
      label,
      discountPaise: Math.min(applyPercentBps(subtotalPaise, bps, null), subtotalPaise),
    };
  }
  const rawPaise = Math.max(0, Math.round(manual.value * 100));
  const capped = Math.min(rawPaise, subtotalPaise);
  const label = `₹${Number.isInteger(manual.value) ? manual.value : (rawPaise / 100).toFixed(2)} Discount`;
  return { label, discountPaise: capped };
}
