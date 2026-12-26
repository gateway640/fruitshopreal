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
