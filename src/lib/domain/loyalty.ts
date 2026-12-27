import type { Paise } from "./money";
import type { DiscountType } from "@/lib/types/domain";

export interface MilestoneRule {
  id: string;
  name: string;
  milestoneSlot: number;
  discountType: DiscountType;
  discountValue: number;
  minBillPaise: Paise;
  maxDiscountPaise: Paise | null;
  validityDays: number;
  eligibleMenuItemIds: string[] | null;
  description: string | null;
  isActive: boolean;
}

export interface StickerEarnResult {
  awarded: boolean;
  boardNumber: number;
  slotNumber: number;
  newCurrentStickers: number;
  newCompletedBoards: number;
  triggeredMilestones: MilestoneRule[];
}

/**
 * Computes sticker award & board rollover for a paid bill.
 * Rule: every paid bill >= minBillForStickerPaise gives EXACTLY 1 sticker,
 * regardless of item quantity or repeat visits on the same day.
 * When slotNumber reaches boardSize, a new board starts cleanly (current_stickers = 0).
 */
export function computeStickerEarn(params: {
  subtotalPaise: Paise;
  minBillForStickerPaise: Paise;
  currentStickers: number;
  completedBoards: number;
  boardSize: number;
  milestoneRules: readonly MilestoneRule[];
}): StickerEarnResult {
  const {
    subtotalPaise,
    minBillForStickerPaise,
    currentStickers,
    completedBoards,
    boardSize,
    milestoneRules,
  } = params;

  if (subtotalPaise < minBillForStickerPaise) {
    return {
      awarded: false,
      boardNumber: completedBoards + 1,
      slotNumber: currentStickers,
      newCurrentStickers: currentStickers,
      newCompletedBoards: completedBoards,
      triggeredMilestones: [],
    };
  }

  const boardNumber = completedBoards + 1;
  const slotNumber = currentStickers + 1;
  const completedNow = slotNumber >= boardSize;
  const newCurrentStickers = completedNow ? 0 : slotNumber;
  const newCompletedBoards = completedNow ? completedBoards + 1 : completedBoards;

  const triggeredMilestones = milestoneRules.filter(
    (rule) => rule.isActive && rule.milestoneSlot === slotNumber
  );

  return {
    awarded: true,
    boardNumber,
    slotNumber,
    newCurrentStickers,
    newCompletedBoards,
    triggeredMilestones,
  };
}

/**
 * Computes decremented sticker counters when reversing a bill.
 */
export function computeStickerReverse(params: {
  currentStickers: number;
  completedBoards: number;
  boardSize: number;
}): { newCurrentStickers: number; newCompletedBoards: number } {
  if (params.currentStickers > 0) {
    return {
      newCurrentStickers: params.currentStickers - 1,
      newCompletedBoards: params.completedBoards,
    };
  }
  if (params.completedBoards > 0) {
    return {
      newCurrentStickers: params.boardSize - 1,
      newCompletedBoards: params.completedBoards - 1,
    };
  }
  return { newCurrentStickers: 0, newCompletedBoards: 0 };
}

export function buildRewardExpiryIso(validityDays: number, from: Date = new Date()): string {
  const d = new Date(from.getTime());
  d.setUTCDate(d.getUTCDate() + Math.max(1, validityDays));
  return d.toISOString();
}

/**
 * Reconciles customer loyalty counters against the immutable sticker_events and paid bills ledgers.
 * Protects the customer dashboard (and sync) if a cached `customers` row lags behind synced bills
 * (for example, `customers.current_stickers = 0` despite an earned sticker event in `sticker_events`).
 */
export function reconcileCustomerLoyaltySnapshot(params: {
  storedCurrentStickers: number;
  storedCompletedBoards: number;
  storedTotalVisits: number;
  storedTotalSpentPaise: number;
  boardSize: number;
  minBillForStickerPaise?: number;
  stickerEvents: ReadonlyArray<{ bill_id?: string | null; event_type: "earn" | "reverse"; delta: number }>;
  paidBills?: ReadonlyArray<{ id?: string; subtotal_paise?: number | null; total_paise: number }>;
}): {
  currentStickers: number;
  completedBoards: number;
  totalNetStickers: number;
  totalVisits: number;
  totalSpentPaise: number;
  missingBillIds: string[];
  isStale: boolean;
} {
  const safeBoardSize = Math.max(2, params.boardSize);
  const minBill = Math.max(0, Number(params.minBillForStickerPaise ?? 0));
  const storedTotalStickers = Math.max(
    0,
    params.storedCompletedBoards * safeBoardSize + params.storedCurrentStickers
  );

  // 1. Net stickers from explicit sticker_events ledger (earn +1, reverse -1)
  const eventBillIds = new Set<string>();
  let ledgerNet = 0;
  for (const ev of params.stickerEvents) {
    if (ev.bill_id) eventBillIds.add(ev.bill_id);
    ledgerNet += ev.event_type === "earn" ? Math.abs(ev.delta || 1) : -Math.abs(ev.delta || 1);
  }
  ledgerNet = Math.max(0, ledgerNet);

  // 2. Include any qualifying `paid` bill missing a sticker_events row (e.g. partial sync!)
  //    Cancelled bills are never in `paidBills`, so they are never double-counted or resurrected.
  const missingBillIds: string[] = [];
  let missingCount = 0;
  if (params.paidBills && params.paidBills.length > 0) {
    const canMatchByBillId = params.stickerEvents.every((ev) => ev.bill_id != null);
    if (canMatchByBillId) {
      for (const b of params.paidBills) {
        if (!b.id || eventBillIds.has(b.id)) continue;
        const qualifyingAmount = Number(b.subtotal_paise ?? b.total_paise ?? 0);
        if (qualifyingAmount >= minBill) {
          missingBillIds.push(b.id);
          missingCount += 1;
        }
      }
    }
  }

  let totalNetStickers = storedTotalStickers;
  if (params.stickerEvents.length > 0 || missingCount > 0) {
    totalNetStickers = ledgerNet + missingCount;
  }

  // Also ensure totalVisits / totalSpent reflect paidBills ledger when available
  let totalVisits = Math.max(0, params.storedTotalVisits);
  let totalSpentPaise = Math.max(0, params.storedTotalSpentPaise);
  if (params.paidBills && params.paidBills.length > 0) {
    const billVisits = params.paidBills.length;
    const billSpend = params.paidBills.reduce((s, b) => s + Math.max(0, Number(b.total_paise || 0)), 0);
    if (billVisits !== totalVisits || billSpend !== totalSpentPaise) {
      totalVisits = billVisits;
      totalSpentPaise = billSpend;
    }
  }

  const currentStickers = totalNetStickers % safeBoardSize;
  const completedBoards = Math.floor(totalNetStickers / safeBoardSize);

  const isStale =
    currentStickers !== params.storedCurrentStickers ||
    completedBoards !== params.storedCompletedBoards ||
    totalVisits !== params.storedTotalVisits ||
    totalSpentPaise !== params.storedTotalSpentPaise;

  return {
    currentStickers,
    completedBoards,
    totalNetStickers,
    totalVisits,
    totalSpentPaise,
    missingBillIds,
    isStale,
  };
}

export interface MissingMilestoneRewardCandidate {
  customer_id: string;
  offer_rule_id: string;
  source_type: "sticker_milestone";
  source_bill_id: string;
  milestone_slot: number;
  title: string;
  conditions_text: string;
  discount_type: DiscountType;
  discount_value: number;
  min_bill_paise: Paise;
  max_discount_paise: Paise | null;
  eligible_menu_item_ids: string[] | null;
  status: "ready";
  issued_at: string;
  expires_at: string;
}

/**
 * Finds un-reversed `earn` sticker_events that crossed an active `sticker_milestone`
 * slot (e.g. 5th sticker = 10% off) without a matching reward row in `rewards`.
 * Safe against cancelled bills (any bill_id with a `reverse` event is skipped)
 * and already-created rewards (deduped by `(source_bill_id, milestone_slot)`).
 */
export function findMissingMilestoneRewards(params: {
  customerId: string;
  stickerEvents: ReadonlyArray<{
    bill_id?: string | null;
    event_type: "earn" | "reverse";
    slot_number: number;
    created_at?: string | null;
  }>;
  existingRewards: ReadonlyArray<{
    source_type?: string | null;
    source_bill_id?: string | null;
    milestone_slot?: number | null;
  }>;
  milestoneRules: readonly MilestoneRule[];
  now?: Date;
}): MissingMilestoneRewardCandidate[] {
  const now = params.now ?? new Date();
  const activeRules = params.milestoneRules.filter(
    (r) => r.isActive && r.milestoneSlot > 0
  );
  if (activeRules.length === 0) return [];

  const reversedBillIds = new Set<string>();
  for (const ev of params.stickerEvents) {
    if (ev.event_type === "reverse" && ev.bill_id) {
      reversedBillIds.add(ev.bill_id);
    }
  }

  const existingKeys = new Set<string>();
  for (const rew of params.existingRewards) {
    if (
      rew.source_type === "sticker_milestone" &&
      rew.source_bill_id &&
      rew.milestone_slot != null
    ) {
      existingKeys.add(`${rew.source_bill_id}:${rew.milestone_slot}`);
    }
  }

  const missing: MissingMilestoneRewardCandidate[] = [];
  for (const ev of params.stickerEvents) {
    if (ev.event_type !== "earn" || !ev.bill_id) continue;
    if (reversedBillIds.has(ev.bill_id)) continue;

    for (const rule of activeRules) {
      if (rule.milestoneSlot !== ev.slot_number) continue;
      const key = `${ev.bill_id}:${rule.milestoneSlot}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      const issuedDate = ev.created_at ? new Date(ev.created_at) : now;
      const safeIssued = Number.isNaN(issuedDate.getTime()) ? now : issuedDate;

      missing.push({
        customer_id: params.customerId,
        offer_rule_id: rule.id,
        source_type: "sticker_milestone",
        source_bill_id: ev.bill_id,
        milestone_slot: rule.milestoneSlot,
        title: rule.name,
        conditions_text:
          rule.description ?? `Valid for ${rule.validityDays} days on next bill`,
        discount_type: rule.discountType,
        discount_value: rule.discountValue,
        min_bill_paise: rule.minBillPaise,
        max_discount_paise: rule.maxDiscountPaise,
        eligible_menu_item_ids: rule.eligibleMenuItemIds,
        status: "ready",
        issued_at: safeIssued.toISOString(),
        expires_at: buildRewardExpiryIso(rule.validityDays, safeIssued),
      });
    }
  }

  return missing;
}
