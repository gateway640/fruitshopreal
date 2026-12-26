import type { Paise } from "./money";

export type BaseUnit = "g" | "ml" | "piece";
export type DisplayUnit = "g" | "kg" | "ml" | "l" | "piece";

export function toBaseUnitQty(qtyDisplay: number, displayUnit: DisplayUnit): number {
  if (displayUnit === "kg" || displayUnit === "l") return Math.round(qtyDisplay * 1000 * 1000) / 1000;
  return Math.round(qtyDisplay * 1000) / 1000;
}

export function formatStockQty(qtyBase: number, displayUnit: DisplayUnit): string {
  if (displayUnit === "kg") return `${Number((qtyBase / 1000).toFixed(2))} kg`;
  if (displayUnit === "l") return `${Number((qtyBase / 1000).toFixed(2))} l`;
  if (displayUnit === "g") return `${Number(qtyBase.toFixed(0))} g`;
  if (displayUnit === "ml") return `${Number(qtyBase.toFixed(0))} ml`;
  return `${Number(qtyBase.toFixed(0))} pc`;
}

/**
 * Weighted average unit cost (paise per base unit) on purchase.
 * Clamps prior stock at >= 0 so temporarily negative inventory never corrupts unit cost.
 */
export function computeWeightedAvgCost(params: {
  currentQtyBase: number;
  currentAvgCostPaisePerUnit: number;
  purchaseQtyBase: number;
  purchaseTotalCostPaise: Paise;
}): { newQtyBase: number; newAvgCostPaisePerUnit: number; unitCostPaise: number } {
  const safePurchaseQty = Math.max(0.001, params.purchaseQtyBase);
  const unitCostPaise = Number((params.purchaseTotalCostPaise / safePurchaseQty).toFixed(4));
  const effectivePriorQty = Math.max(0, params.currentQtyBase);
  const totalValue = effectivePriorQty * params.currentAvgCostPaisePerUnit + params.purchaseTotalCostPaise;
  const totalQty = effectivePriorQty + safePurchaseQty;
  const newAvgCostPaisePerUnit = Number((totalValue / totalQty).toFixed(4));

  return {
    newQtyBase: Number((params.currentQtyBase + safePurchaseQty).toFixed(3)),
    newAvgCostPaisePerUnit,
    unitCostPaise,
  };
}

export interface RecipeDeltaRow {
  menuItemId: string | null;
  sizeId: string | null;
  addonId: string | null;
  stockItemId: string;
  qtyDelta: number; // positive = consume, negative = modifier reduction
}

/**
 * Aggregates ingredient deductions for a single bill line (quantity + chosen size + add-ons).
 * Per ingredient, clamps final consumption at >= 0.
 */
export function computeBillLineRecipeUsage(params: {
  menuItemId: string;
  sizeId: string | null;
  addonIds: readonly string[];
  quantity: number;
  recipes: readonly RecipeDeltaRow[];
}): Array<{ stockItemId: string; qtyToDeduct: number }> {
  const totals = new Map<string, number>();

  for (const row of params.recipes) {
    const matchesItem =
      row.menuItemId === params.menuItemId &&
      row.addonId === null &&
      (row.sizeId === null || row.sizeId === params.sizeId);
    const matchesAddon = row.addonId !== null && params.addonIds.includes(row.addonId);
    if (!matchesItem && !matchesAddon) continue;

    const prev = totals.get(row.stockItemId) ?? 0;
    totals.set(row.stockItemId, prev + row.qtyDelta);
  }

  const out: Array<{ stockItemId: string; qtyToDeduct: number }> = [];
  for (const [stockItemId, perUnitQty] of totals.entries()) {
    const clampedPerUnit = Math.max(0, perUnitQty);
    const totalDeduct = Number((clampedPerUnit * params.quantity).toFixed(3));
    if (totalDeduct > 0) {
      out.push({ stockItemId, qtyToDeduct: totalDeduct });
    }
  }
  return out;
}

/**
 * Daily correction variance calculator (Story 7):
 * System 4.0 kg, actual 3.4 kg, spoiled 0.4 kg ->
 *   wastageDelta = -0.4 kg
 *   unexplainedAdjustmentDelta = -0.2 kg
 */
export function computeDailyCorrection(params: {
  systemQtyBase: number;
  actualQtyBase: number;
  spoiledQtyBase: number;
}): { wastageDelta: number; adjustmentDelta: number; newQtyBase: number } {
  const safeSpoiled = Math.max(0, params.spoiledQtyBase);
  const wastageDelta = safeSpoiled > 0 ? Number((-safeSpoiled).toFixed(3)) : 0;
  const expectedAfterSpoilage = params.systemQtyBase - safeSpoiled;
  const adjustmentDelta = Number((params.actualQtyBase - expectedAfterSpoilage).toFixed(3));
  return {
    wastageDelta,
    adjustmentDelta: Object.is(adjustmentDelta, -0) ? 0 : adjustmentDelta,
    newQtyBase: Number(params.actualQtyBase.toFixed(3)),
  };
}

/**
 * Computes low-stock alert & suggested purchase qty based on recent daily use.
 */
export function computeLowStockInsight(params: {
  currentQtyBase: number;
  lowStockQtyBase: number;
  recentDailyUsageBase: number;
  targetDaysCover: number;
}): { isLow: boolean; daysLeft: number | null; suggestedBuyBase: number } {
  const daily = Math.max(0, params.recentDailyUsageBase);
  const daysLeft = daily > 0 ? Number((params.currentQtyBase / daily).toFixed(1)) : null;
  const lowByDays = daysLeft !== null && daysLeft < params.targetDaysCover;
  const lowByThreshold = params.currentQtyBase <= params.lowStockQtyBase;
  const isLow = lowByDays || lowByThreshold;

  const targetQty = Math.max(params.lowStockQtyBase * 1.5, daily * (params.targetDaysCover + 1));
  const suggestedBuyBase = isLow ? Math.max(0, Math.ceil(targetQty - params.currentQtyBase)) : 0;

  return { isLow, daysLeft, suggestedBuyBase };
}
