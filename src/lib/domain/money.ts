/**
 * Integer-paise monetary utilities.
 * All prices, totals, taxes, discounts and cash values are integer paise (₹1 = 100 paise).
 */

export type Paise = number;

export function assertIntegerPaise(value: number, label = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer in paise (received ${value})`);
  }
  return value;
}

export function rupeesToPaise(rupees: number): Paise {
  return Math.round(rupees * 100);
}

/**
 * Formats integer paise in Indian Rupee notation (e.g., 17600 -> "₹176", 2390 -> "₹23.90").
 */
export function formatInr(paise: Paise, options?: { showZeroDecimals?: boolean }): string {
  const safe = assertIntegerPaise(paise, "paise");
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const formattedWhole = whole.toLocaleString("en-IN");
  const showDecimals = options?.showZeroDecimals ?? frac !== 0;
  const body = showDecimals
    ? `${formattedWhole}.${String(frac).padStart(2, "0")}`
    : formattedWhole;
  return negative ? `-₹${body}` : `₹${body}`;
}

/**
 * Rounds an integer paise total to the nearest ₹1 (100 paise), returning rounded total and round-off delta.
 * Half-up rule: 50 paise rounds up to the next rupee.
 */
export function roundToNearestRupee(paise: Paise): { roundedPaise: Paise; roundOffPaise: Paise } {
  const safe = assertIntegerPaise(paise, "paise");
  const sign = safe < 0 ? -1 : 1;
  const abs = Math.abs(safe);
  const rem = abs % 100;
  const roundedAbs = rem >= 50 ? abs + (100 - rem) : abs - rem;
  const roundedPaise = sign * roundedAbs;
  return {
    roundedPaise,
    roundOffPaise: roundedPaise - safe,
  };
}

/**
 * Computes percentage of integer paise using basis points (1000 bps = 10%, 2000 bps = 20%)
 * with half-up integer rounding and optional cap.
 */
export function applyPercentBps(amountPaise: Paise, bps: number, maxCapPaise?: number | null): Paise {
  const safe = Math.max(0, assertIntegerPaise(amountPaise, "amountPaise"));
  if (bps <= 0) return 0;
  const raw = Math.floor((safe * bps + 5000) / 10000);
  const capped = maxCapPaise != null && maxCapPaise > 0 ? Math.min(raw, maxCapPaise) : raw;
  return Math.min(capped, safe);
}
