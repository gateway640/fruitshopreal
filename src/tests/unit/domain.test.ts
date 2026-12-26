import { describe, expect, it } from "vitest";
import { allocateDiscountProportionally, calculateBillTax } from "@/lib/domain/gst";
import { evaluateOffers } from "@/lib/domain/offers";
import { computeStickerEarn, computeStickerReverse } from "@/lib/domain/loyalty";
import {
  computeBillLineRecipeUsage,
  computeDailyCorrection,
  computeLowStockInsight,
  computeWeightedAvgCost,
} from "@/lib/domain/stock";
import { formatBillNumber, getIndianFinancialYear, getNextBillAndToken } from "@/lib/domain/numbering";
import { buildWhatsAppBillText, buildWhatsAppUrl } from "@/lib/domain/whatsapp";

describe("Acceptance Test #1: Discount selection + GST + rounding", () => {
  it("2x Mango (₹80) + 1x Sweet Lime (₹60) = ₹220 picks 20% above ₹200 over 10% welcome", () => {
    const result = evaluateOffers({
      subtotalPaise: 22000,
      items: [
        { menuItemId: "mango", unitBasePricePaise: 8000, unitTotalPricePaise: 8000, quantity: 2 },
        { menuItemId: "mosambi", unitBasePricePaise: 6000, unitTotalPricePaise: 6000, quantity: 1 },
      ],
      rewards: [
        {
          id: "rew-welcome",
          title: "Welcome 10% Off",
          discountType: "percent",
          discountValue: 1000,
          minBillPaise: 0,
          maxDiscountPaise: 10000,
          eligibleMenuItemIds: null,
          status: "ready",
          expiresAt: "2027-01-24T00:00:00.000Z",
        },
      ],
      offerRules: [
        {
          id: "rule-200",
          name: "20% Off Above ₹200",
          offerType: "bill_amount",
          discountType: "percent",
          discountValue: 2000,
          minBillPaise: 20000,
          maxDiscountPaise: 20000,
          eligibleMenuItemIds: null,
          birthdayDaysBefore: 0,
          birthdayDaysAfter: 7,
          isActive: true,
          startsAt: null,
          endsAt: null,
        },
      ],
      now: new Date("2026-12-24T10:00:00.000Z"),
    });

    expect(result.best).toEqual({
      sourceType: "offer_rule",
      sourceId: "rule-200",
      label: "20% Off Above ₹200",
      discountPaise: 4400,
    });
    expect(result.candidates).toHaveLength(2);
  });

  it("computes tax-inclusive regular GST after discount -> ₹176.00 total", () => {
    const tax = calculateBillTax({
      lines: [
        { id: "l1", lineSubtotalPaise: 16000, taxRateBps: 500 },
        { id: "l2", lineSubtotalPaise: 6000, taxRateBps: 500 },
      ],
      billDiscountPaise: 4400,
      gstMode: "regular",
      priceTaxMode: "inclusive",
    });

    expect(tax.discountPaise).toBe(4400);
    expect(tax.totalPaise).toBe(17600);
    expect(tax.roundOffPaise).toBe(0);
    expect(tax.taxablePaise + tax.cgstPaise + tax.sgstPaise).toBe(17600);
    expect(tax.lines[0]!.lineDiscountPaise + tax.lines[1]!.lineDiscountPaise).toBe(4400);
  });

  it("computes composition scheme as zero tax Bill of Supply", () => {
    const tax = calculateBillTax({
      lines: [{ id: "l1", lineSubtotalPaise: 22000, taxRateBps: 500 }],
      billDiscountPaise: 4400,
      gstMode: "composition",
      priceTaxMode: "inclusive",
    });
    expect(tax.cgstPaise).toBe(0);
    expect(tax.sgstPaise).toBe(0);
    expect(tax.totalPaise).toBe(17600);
  });

  it("computes tax-exclusive regular GST with round-off", () => {
    const tax = calculateBillTax({
      lines: [{ id: "l1", lineSubtotalPaise: 10000, taxRateBps: 500 }],
      billDiscountPaise: 0,
      gstMode: "regular",
      priceTaxMode: "exclusive",
    });
    expect(tax.taxablePaise).toBe(10000);
    expect(tax.cgstPaise).toBe(250);
    expect(tax.sgstPaise).toBe(250);
    expect(tax.totalPaise).toBe(10500);
  });

  it("allocates odd-paise discount across mixed lines without losing a single paisa", () => {
    const alloc = allocateDiscountProportionally([3333, 3333, 3334], 100);
    expect(alloc.reduce((s, x) => s + x, 0)).toBe(100);
  });

  it("computes free_item reward on cheapest eligible base unit and enforces cap", () => {
    const res = evaluateOffers({
      subtotalPaise: 19000,
      items: [
        { menuItemId: "mango", unitBasePricePaise: 11000, unitTotalPricePaise: 13000, quantity: 1 },
        { menuItemId: "mosambi", unitBasePricePaise: 6000, unitTotalPricePaise: 6000, quantity: 1 },
      ],
      rewards: [
        {
          id: "free-1",
          title: "Free Juice",
          discountType: "free_item",
          discountValue: 1,
          minBillPaise: 0,
          maxDiscountPaise: 10000,
          eligibleMenuItemIds: null,
          status: "ready",
          expiresAt: "2027-01-24T00:00:00.000Z",
        },
      ],
      offerRules: [],
      now: new Date("2026-12-24T10:00:00.000Z"),
    });
    expect(res.best?.discountPaise).toBe(6000);
  });

  it("breaks ties in favor of offer_rule so personal rewards stay saved", () => {
    const res = evaluateOffers({
      subtotalPaise: 10000,
      items: [{ menuItemId: "mango", unitBasePricePaise: 10000, unitTotalPricePaise: 10000, quantity: 1 }],
      rewards: [
        {
          id: "rew-1",
          title: "Welcome 10%",
          discountType: "percent",
          discountValue: 1000,
          minBillPaise: 0,
          maxDiscountPaise: 10000,
          eligibleMenuItemIds: null,
          status: "ready",
          expiresAt: "2027-01-24T00:00:00.000Z",
        },
      ],
      offerRules: [
        {
          id: "rule-1",
          name: "Store 10%",
          offerType: "bill_amount",
          discountType: "percent",
          discountValue: 1000,
          minBillPaise: 0,
          maxDiscountPaise: 10000,
          eligibleMenuItemIds: null,
          birthdayDaysBefore: 0,
          birthdayDaysAfter: 0,
          isActive: true,
          startsAt: null,
          endsAt: null,
        },
      ],
      now: new Date("2026-12-24T10:00:00.000Z"),
    });
    expect(res.best?.sourceType).toBe("offer_rule");
  });
});

describe("Acceptance Test #2: Stickers, milestones, rollover, reversal", () => {
  const milestones = [
    {
      id: "m5",
      name: "5th Sticker 10%",
      milestoneSlot: 5,
      discountType: "percent" as const,
      discountValue: 1000,
      minBillPaise: 0,
      maxDiscountPaise: 10000,
      validityDays: 30,
      eligibleMenuItemIds: null,
      description: null,
      isActive: true,
    },
    {
      id: "m10",
      name: "10th Sticker Free Juice",
      milestoneSlot: 10,
      discountType: "free_item" as const,
      discountValue: 1,
      minBillPaise: 0,
      maxDiscountPaise: 10000,
      validityDays: 30,
      eligibleMenuItemIds: null,
      description: null,
      isActive: true,
    },
  ];

  it("awards 1 sticker per paid bill even twice on the same day", () => {
    const morning = computeStickerEarn({
      subtotalPaise: 8000,
      minBillForStickerPaise: 0,
      currentStickers: 0,
      completedBoards: 0,
      boardSize: 10,
      milestoneRules: milestones,
    });
    const evening = computeStickerEarn({
      subtotalPaise: 24000,
      minBillForStickerPaise: 0,
      currentStickers: morning.newCurrentStickers,
      completedBoards: morning.newCompletedBoards,
      boardSize: 10,
      milestoneRules: milestones,
    });
    expect(morning.slotNumber).toBe(1);
    expect(evening.slotNumber).toBe(2);
    expect(evening.newCurrentStickers).toBe(2);
  });

  it("triggers 10th milestone and starts a fresh board cleanly", () => {
    const earn10 = computeStickerEarn({
      subtotalPaise: 8000,
      minBillForStickerPaise: 0,
      currentStickers: 9,
      completedBoards: 0,
      boardSize: 10,
      milestoneRules: milestones,
    });
    expect(earn10.slotNumber).toBe(10);
    expect(earn10.newCurrentStickers).toBe(0);
    expect(earn10.newCompletedBoards).toBe(1);
    expect(earn10.triggeredMilestones.map((m) => m.id)).toEqual(["m10"]);

    expect(
      computeStickerReverse({
        currentStickers: earn10.newCurrentStickers,
        completedBoards: earn10.newCompletedBoards,
        boardSize: 10,
      })
    ).toEqual({ newCurrentStickers: 9, newCompletedBoards: 0 });
  });
});

describe("Acceptance Test #3 & Story 7: Stock recipes, weighted avg cost, variance", () => {
  it("reduces mango by 400g for two Mango Juices and applies Less sugar delta safely", () => {
    const usage = computeBillLineRecipeUsage({
      menuItemId: "mango",
      sizeId: "reg",
      addonIds: ["less-sugar"],
      quantity: 2,
      recipes: [
        { menuItemId: "mango", sizeId: "reg", addonId: null, stockItemId: "s-mango", qtyDelta: 200 },
        { menuItemId: "mango", sizeId: "reg", addonId: null, stockItemId: "s-sugar", qtyDelta: 20 },
        { menuItemId: "mango", sizeId: "reg", addonId: null, stockItemId: "s-cup", qtyDelta: 1 },
        { menuItemId: null, sizeId: null, addonId: "less-sugar", stockItemId: "s-sugar", qtyDelta: -10 },
      ],
    });
    expect(usage).toEqual([
      { stockItemId: "s-mango", qtyToDeduct: 400 },
      { stockItemId: "s-sugar", qtyToDeduct: 20 },
      { stockItemId: "s-cup", qtyToDeduct: 2 },
    ]);
  });

  it("splits Story 7 spoiled fruit (0.4 kg) and unexplained variance (0.2 kg)", () => {
    const corr = computeDailyCorrection({
      systemQtyBase: 4000,
      actualQtyBase: 3400,
      spoiledQtyBase: 400,
    });
    expect(corr).toEqual({ wastageDelta: -400, adjustmentDelta: -200, newQtyBase: 3400 });
  });

  it("computes weighted average cost clamping negative prior stock to 0", () => {
    const avg = computeWeightedAvgCost({
      currentQtyBase: -200,
      currentAvgCostPaisePerUnit: 8,
      purchaseQtyBase: 10000,
      purchaseTotalCostPaise: 100000, // ₹1,000 for 10 kg = 10 paise/g
    });
    expect(avg.newQtyBase).toBe(9800);
    expect(avg.newAvgCostPaisePerUnit).toBe(10);
  });

  it("triggers Buy alert when under 2 days of cover", () => {
    const low = computeLowStockInsight({
      currentQtyBase: 4000,
      lowStockQtyBase: 1000,
      recentDailyUsageBase: 3000,
      targetDaysCover: 2,
    });
    expect(low.isLow).toBe(true);
    expect(low.daysLeft).toBe(1.3);
    expect(low.suggestedBuyBase).toBeGreaterThan(0);
  });
});

describe("Indian FY numbering & WhatsApp formatting", () => {
  it("rolls FY boundary in April and stays <= 16 characters", () => {
    expect(getIndianFinancialYear("2026-03-31")).toBe("2025-26");
    expect(getIndianFinancialYear("2026-04-01")).toBe("2026-27");
    const num = formatBillNumber("FJ", "2026-27", 1);
    expect(num).toBe("FJ2627-00001");
    expect(num.length).toBeLessThanOrEqual(16);

    const next = getNextBillAndToken({
      prefix: "FJ",
      now: new Date("2026-12-24T10:00:00.000Z"),
      lastBillSeq: 19,
      lastTokenDate: "2026-12-23",
      lastTokenNumber: 42,
    });
    expect(next.billSeq).toBe(20);
    expect(next.tokenNumber).toBe(1);
  });

  it("builds valid wa.me bill URL without failing for missing phone", () => {
    const text = buildWhatsAppBillText({
      shopName: "FreshSip",
      gstMode: "composition",
      billNumber: "FJ2627-00001",
      dateFormatted: "24 Dec 2026",
      tokenNumber: 1,
      lines: [{ name: "Mango Juice", qty: 2, lineTotalPaise: 16000 }],
      subtotalPaise: 16000,
      discountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      roundOffPaise: 0,
      totalPaise: 16000,
      stickerCount: 1,
      boardSize: 10,
    });
    expect(text).toContain("BILL OF SUPPLY");
    expect(buildWhatsAppUrl("9876543210", text)).toContain("https://wa.me/919876543210?text=");
    expect(buildWhatsAppUrl(null, text)).toBeNull();
  });
});
