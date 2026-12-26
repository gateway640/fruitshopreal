import { describe, expect, it } from "vitest";
import { replaySyncEventsIdempotently } from "@/lib/offline/sync-engine";
import { computeStickerEarn, computeStickerReverse } from "@/lib/domain/loyalty";

describe("Acceptance Test #5 & #6: Referral gating & 20-bill offline sync idempotency", () => {
  it("replays 20 offline bills twice -> exactly 20 bills, 20 stickers, 20 stock deductions", () => {
    const bills = new Map<string, number>();
    let stickers = 0;
    let mangoDeductedG = 0;
    const processed = new Set<string>();

    const events = Array.from({ length: 20 }, (_, i) => ({
      idempotency_key: `bill_bundle:create:bill-${i + 1}`,
      client_seq: i + 1,
      billId: `bill-${i + 1}`,
      mangoG: 200,
    }));

    const firstPass = replaySyncEventsIdempotently(events, processed, (ev) => {
      bills.set(ev.billId, 8000);
      stickers += 1;
      mangoDeductedG += ev.mangoG;
    });

    // Simulate network retry / duplicate push of the exact same 20 events
    const secondPass = replaySyncEventsIdempotently(events, processed, (ev) => {
      bills.set(ev.billId, 8000);
      stickers += 1;
      mangoDeductedG += ev.mangoG;
    });

    expect(firstPass).toEqual({ applied: 20, skipped: 0 });
    expect(secondPass).toEqual({ applied: 0, skipped: 20 });
    expect(bills.size).toBe(20);
    expect(stickers).toBe(20);
    expect(mangoDeductedG).toBe(4000);
  });

  it("handles Acceptance Test #4: cancelling a bill reverses sticker once", () => {
    const processed = new Set<string>();
    let currentStickers = 0;
    let completedBoards = 0;

    const earn = computeStickerEarn({
      subtotalPaise: 8000,
      minBillForStickerPaise: 0,
      currentStickers,
      completedBoards,
      boardSize: 10,
      milestoneRules: [],
    });
    currentStickers = earn.newCurrentStickers;
    completedBoards = earn.newCompletedBoards;

    const cancelEvent = [{ idempotency_key: "bill_bundle:cancel:b1", client_seq: 2 }];
    const applyCancel = () => {
      const rev = computeStickerReverse({ currentStickers, completedBoards, boardSize: 10 });
      currentStickers = rev.newCurrentStickers;
      completedBoards = rev.newCompletedBoards;
    };

    replaySyncEventsIdempotently(cancelEvent, processed, applyCancel);
    replaySyncEventsIdempotently(cancelEvent, processed, applyCancel);

    expect(currentStickers).toBe(0);
    expect(completedBoards).toBe(0);
  });
});
