import { describe, expect, it } from "vitest";
import {
  findMissingMilestoneRewards,
  reconcileCustomerLoyaltySnapshot,
  type MilestoneRule,
} from "@/lib/domain/loyalty";
import { resolveBillCollisionNumbers } from "@/lib/domain/numbering";
import { computeManualDiscount } from "@/lib/domain/offers";
import { sha256Hex } from "@/lib/offline/crypto-local";
import { extractQrToken, mergeSavedCoupons } from "@/lib/offline/saved-coupons";
import { collectPendingEntityIds, hasRecordChanged } from "@/lib/offline/sync-engine";
import type { SavedCouponDto, SyncOutboxRecord } from "@/lib/types/domain";

describe("Customer sticker reconciliation against immutable ledger", () => {
  it("heals stale customers row (siva: stored 0, 1 earn sticker_event, 1 paid bill Rs 144)", () => {
    const res = reconcileCustomerLoyaltySnapshot({
      storedCurrentStickers: 0,
      storedCompletedBoards: 0,
      storedTotalVisits: 0,
      storedTotalSpentPaise: 0,
      boardSize: 10,
      stickerEvents: [{ event_type: "earn", delta: 1 }],
      paidBills: [{ total_paise: 14400 }],
    });
    expect(res).toEqual({
      currentStickers: 1,
      completedBoards: 0,
      totalNetStickers: 1,
      totalVisits: 1,
      totalSpentPaise: 14400,
      missingBillIds: [],
      isStale: true,
    });
  });

  it("handles reversals and board rollovers cleanly", () => {
    const events = [
      ...Array.from({ length: 11 }, () => ({ event_type: "earn" as const, delta: 1 })),
      { event_type: "reverse" as const, delta: -1 },
    ];
    const res = reconcileCustomerLoyaltySnapshot({
      storedCurrentStickers: 0,
      storedCompletedBoards: 0,
      storedTotalVisits: 0,
      storedTotalSpentPaise: 0,
      boardSize: 10,
      stickerEvents: events,
    });
    expect(res.totalNetStickers).toBe(10);
    expect(res.currentStickers).toBe(0);
    expect(res.completedBoards).toBe(1);
    expect(res.isStale).toBe(true);
  });

  it("preserves stored counters when no sticker events are present yet", () => {
    const res = reconcileCustomerLoyaltySnapshot({
      storedCurrentStickers: 3,
      storedCompletedBoards: 0,
      storedTotalVisits: 3,
      storedTotalSpentPaise: 51300,
      boardSize: 10,
      stickerEvents: [],
    });
    expect(res.isStale).toBe(false);
    expect(res.currentStickers).toBe(3);
  });

  it("never drops a 4th sticker when 4 paid bills exist but only 3 sticker_events synced", () => {
    const res = reconcileCustomerLoyaltySnapshot({
      storedCurrentStickers: 4,
      storedCompletedBoards: 0,
      storedTotalVisits: 4,
      storedTotalSpentPaise: 60000,
      boardSize: 10,
      minBillForStickerPaise: 0,
      stickerEvents: [
        { bill_id: "b1", event_type: "earn", delta: 1 },
        { bill_id: "b2", event_type: "earn", delta: 1 },
        { bill_id: "b3", event_type: "earn", delta: 1 },
      ],
      paidBills: [
        { id: "b1", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b2", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b3", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b4", subtotal_paise: 15000, total_paise: 15000 },
      ],
    });
    expect(res.currentStickers).toBe(4);
    expect(res.totalVisits).toBe(4);
    expect(res.missingBillIds).toEqual(["b4"]);
    expect(res.isStale).toBe(false);
  });

  it("respects minBillForStickerPaise and never counts cancelled bills (absent from paidBills)", () => {
    const res = reconcileCustomerLoyaltySnapshot({
      storedCurrentStickers: 3,
      storedCompletedBoards: 0,
      storedTotalVisits: 4,
      storedTotalSpentPaise: 47000,
      boardSize: 10,
      minBillForStickerPaise: 5000,
      stickerEvents: [
        { bill_id: "b1", event_type: "earn", delta: 1 },
        { bill_id: "b2", event_type: "earn", delta: 1 },
        { bill_id: "b3", event_type: "earn", delta: 1 },
        { bill_id: "b-cancelled", event_type: "earn", delta: 1 },
        { bill_id: "b-cancelled", event_type: "reverse", delta: -1 },
      ],
      paidBills: [
        { id: "b1", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b2", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b3", subtotal_paise: 15000, total_paise: 15000 },
        { id: "b-tiny", subtotal_paise: 2000, total_paise: 2000 },
      ],
    });
    expect(res.currentStickers).toBe(3);
    expect(res.missingBillIds).toEqual([]);
  });
});

describe("VIP gift coupon QR extraction & dashboard merge", () => {
  it("extracts clean token from full URLs, query params, hashes, trailing slashes, or raw strings", () => {
    expect(extractQrToken("https://freshsip.app/c/cpn_abc123def456")).toBe("cpn_abc123def456");
    expect(extractQrToken("http://localhost:3000/c/cpn_abc123def456/?foo=bar#top")).toBe("cpn_abc123def456");
    expect(extractQrToken("  /c/cpn_vip20/  ")).toBe("cpn_vip20");
    expect(extractQrToken("cpn_vip20")).toBe("cpn_vip20");
    expect(extractQrToken("card_998877")).toBe("card_998877");
  });

  it("merges server & local saved coupons and lets authoritative server status win", () => {
    const local: SavedCouponDto[] = [
      {
        token: "cpn_vip20",
        label: "VIP Customer Gift",
        discount_type: "percent",
        discount_value: 2000,
        min_bill_paise: 0,
        max_discount_paise: null,
        status: "unused",
        expires_at: "2027-01-26T00:00:00.000Z",
        used_at: null,
        saved_at: "2026-12-26T18:00:00.000Z",
      },
    ];
    const server: SavedCouponDto[] = [
      {
        id: "c1",
        token: "cpn_vip20",
        label: "VIP Customer Gift",
        discount_type: "percent",
        discount_value: 2000,
        min_bill_paise: 0,
        max_discount_paise: null,
        status: "used",
        expires_at: "2027-01-26T00:00:00.000Z",
        used_at: "2026-12-26T19:00:00.000Z",
      },
    ];
    const merged = mergeSavedCoupons(server, local);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.status).toBe("used");
    expect(merged[0]!.saved_at).toBe("2026-12-26T18:00:00.000Z");
  });
});

describe("Sync engine conflict protection & change diffing", () => {
  it("protects every nested entity ID in pending bill/cancel/merge outbox events", () => {
    const events: SyncOutboxRecord[] = [
      {
        id: "e1",
        device_id: "tablet-1",
        client_seq: 1,
        idempotency_key: "k1",
        entity_type: "bill_bundle",
        operation: "create",
        payload_json: JSON.stringify({
          bill: { id: "b1", customer_id: "cust-1", check_in_id: "ci-1" },
          updated_customer: { id: "cust-1" },
          used_reward_id: "rew-used",
          used_coupon_id: "cpn-used",
          resolved_check_in_ids: ["ci-2"],
          new_rewards: [{ id: "rew-new" }],
          stock_qty_updates: [{ stock_item_id: "stk-1", current_qty: 100 }],
        }),
        status: "pending",
        error_message: null,
        created_at: "2026-12-26T00:00:00.000Z",
        synced_at: null,
      },
      {
        id: "e2",
        device_id: "tablet-1",
        client_seq: 2,
        idempotency_key: "k2",
        entity_type: "customer",
        operation: "merge",
        payload_json: JSON.stringify({ primary_id: "p1", duplicate_id: "d1" }),
        status: "failed",
        error_message: "offline",
        created_at: "2026-12-26T00:01:00.000Z",
        synced_at: null,
      },
    ];
    const protectedIds = collectPendingEntityIds(events);
    for (const id of ["b1", "cust-1", "ci-1", "ci-2", "rew-used", "cpn-used", "rew-new", "stk-1", "p1", "d1"]) {
      expect(protectedIds.has(id)).toBe(true);
    }
  });

  it("suppresses spurious re-renders when incoming server row matches local row", () => {
    const local = { id: "ci-1", status: "waiting", checked_in_at: "2026-12-26T18:00:00Z", resolved_at: null };
    expect(hasRecordChanged(local, { ...local })).toBe(false);
    expect(hasRecordChanged(local, { id: "ci-1", status: "waiting", resolved_at: undefined })).toBe(false);
    expect(hasRecordChanged(local, { ...local, status: "billed" })).toBe(true);
  });

  it("computes standard SHA-256 hex digest", async () => {
    await expect(sha256Hex("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });

  it("re-sequences a colliding bill FJ2627-00001 cleanly past existing server bills", () => {
    const resolved = resolveBillCollisionNumbers({
      prefix: "FJ",
      financialYear: "2026-27",
      desiredSeq: 1,
      desiredToken: 1,
      maxExistingSeqInFy: 5,
      counterSeqInFy: 5,
      maxExistingTokenOnDate: 2,
      hasBillNumberOrSeqConflict: true,
      hasTokenConflict: true,
    });
    expect(resolved).toEqual({
      billSeq: 6,
      billNumber: "FJ2627-00006",
      tokenNumber: 3,
      changed: true,
    });
    expect(resolved.billNumber.length).toBeLessThanOrEqual(16);
  });
});

describe("Milestone reward auto-heal & manual discount calculation", () => {
  const rules: MilestoneRule[] = [
    {
      id: "rule-5",
      name: "5th Sticker: 10% Off",
      milestoneSlot: 5,
      discountType: "percent",
      discountValue: 1000,
      minBillPaise: 0,
      maxDiscountPaise: null,
      validityDays: 30,
      eligibleMenuItemIds: null,
      description: null,
      isActive: true,
    },
    {
      id: "rule-10",
      name: "10th Sticker: Free Juice",
      milestoneSlot: 10,
      discountType: "free_item",
      discountValue: 10000,
      minBillPaise: 0,
      maxDiscountPaise: 10000,
      validityDays: 30,
      eligibleMenuItemIds: null,
      description: null,
      isActive: true,
    },
  ];

  it("creates missing 5th-sticker 10% reward and skips reversed or already-rewarded slots", () => {
    const missing = findMissingMilestoneRewards({
      customerId: "cust-1",
      stickerEvents: [
        { bill_id: "b4", event_type: "earn", slot_number: 4, created_at: "2026-12-20T10:00:00.000Z" },
        { bill_id: "b5-rev", event_type: "earn", slot_number: 5, created_at: "2026-12-21T10:00:00.000Z" },
        { bill_id: "b5-rev", event_type: "reverse", slot_number: 5, created_at: "2026-12-21T10:05:00.000Z" },
        { bill_id: "b5-ok", event_type: "earn", slot_number: 5, created_at: "2026-12-22T10:00:00.000Z" },
        { bill_id: "b10-done", event_type: "earn", slot_number: 10, created_at: "2026-12-25T10:00:00.000Z" },
      ],
      existingRewards: [
        { source_type: "sticker_milestone", source_bill_id: "b10-done", milestone_slot: 10 },
      ],
      milestoneRules: rules,
    });
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({
      customer_id: "cust-1",
      offer_rule_id: "rule-5",
      source_type: "sticker_milestone",
      source_bill_id: "b5-ok",
      milestone_slot: 5,
      title: "5th Sticker: 10% Off",
      discount_type: "percent",
      discount_value: 1000,
      status: "ready",
    });
  });

  it("computes percent and flat manual discounts cleanly and caps at bill subtotal", () => {
    expect(
      computeManualDiscount({ subtotalPaise: 15000, manual: { mode: "percent", value: 10 } })
    ).toEqual({ label: "10% Discount", discountPaise: 1500 });

    expect(
      computeManualDiscount({ subtotalPaise: 12000, manual: { mode: "flat", value: 200 } })
    ).toEqual({ label: "₹200 Discount", discountPaise: 12000 });

    expect(
      computeManualDiscount({ subtotalPaise: 10000, manual: { mode: "percent", value: 150 } })
    ).toEqual({ label: "100% Discount", discountPaise: 10000 });
  });
});
