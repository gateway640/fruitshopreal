import { describe, expect, it } from "vitest";
import { applyPercentBps, formatInr, roundToNearestRupee, rupeesToPaise } from "@/lib/domain/money";
import { generateUuidV7 } from "@/lib/offline/crypto-local";

describe("money utilities (integer paise)", () => {
  it("formats INR values cleanly", () => {
    expect(formatInr(17600)).toBe("₹176");
    expect(formatInr(17600, { showZeroDecimals: true })).toBe("₹176.00");
    expect(formatInr(2390)).toBe("₹23.90");
    expect(formatInr(-5000)).toBe("-₹50");
    expect(formatInr(12345600)).toBe("₹1,23,456");
  });

  it("converts rupees safely to integer paise", () => {
    expect(rupeesToPaise(23.9)).toBe(2390);
    expect(rupeesToPaise(80)).toBe(8000);
  });

  it("applies basis-point percentages with caps matching Acceptance Test #1", () => {
    // ₹220 cart (22000 paise): 10% welcome = ₹22, 20% bill offer = ₹44
    expect(applyPercentBps(22000, 1000, 10000)).toBe(2200);
    expect(applyPercentBps(22000, 2000, 20000)).toBe(4400);
    // Cap enforcement
    expect(applyPercentBps(150000, 2000, 10000)).toBe(10000);
    // Never exceeds bill total
    expect(applyPercentBps(5000, 15000, 20000)).toBe(5000);
  });

  it("rounds to nearest rupee half-up and reports round-off delta", () => {
    expect(roundToNearestRupee(17649)).toEqual({ roundedPaise: 17600, roundOffPaise: -49 });
    expect(roundToNearestRupee(17650)).toEqual({ roundedPaise: 17700, roundOffPaise: 50 });
    expect(roundToNearestRupee(17600)).toEqual({ roundedPaise: 17600, roundOffPaise: 0 });
  });
});

describe("UUIDv7 generator", () => {
  it("generates unique, monotonically ordered RFC 9562 v7 UUIDs", () => {
    const ids = Array.from({ length: 50 }, () => generateUuidV7());
    expect(new Set(ids).size).toBe(50);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
  });
});
