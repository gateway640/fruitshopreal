import { roundToNearestRupee, type Paise } from "./money";
import type { GstMode, PriceTaxMode } from "@/lib/types/domain";

export interface TaxLineInput {
  id: string;
  lineSubtotalPaise: Paise;
  taxRateBps: number; // e.g. 500 = 5.00%
}

export interface TaxLineResult {
  id: string;
  lineSubtotalPaise: Paise;
  lineDiscountPaise: Paise;
  lineTaxablePaise: Paise;
  lineCgstPaise: Paise;
  lineSgstPaise: Paise;
  lineTotalPaise: Paise;
}

export interface BillTaxSummary {
  subtotalPaise: Paise;
  discountPaise: Paise;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
  lines: TaxLineResult[];
}

/**
 * Distributes a bill-level discount proportionally across lines using the
 * largest-remainder method so allocated line discounts sum EXACTLY to billDiscountPaise.
 */
export function allocateDiscountProportionally(
  lineSubtotals: readonly Paise[],
  billDiscountPaise: Paise
): Paise[] {
  const totalSubtotal = lineSubtotals.reduce((sum, v) => sum + Math.max(0, v), 0);
  const safeDiscount = Math.min(Math.max(0, billDiscountPaise), totalSubtotal);
  if (safeDiscount === 0 || totalSubtotal === 0) {
    return lineSubtotals.map(() => 0);
  }

  const shares = lineSubtotals.map((subtotal, index) => {
    const safeSub = Math.max(0, subtotal);
    const exactNumerator = safeSub * safeDiscount;
    const base = Math.floor(exactNumerator / totalSubtotal);
    const remainder = exactNumerator % totalSubtotal;
    return { index, base, remainder, max: safeSub };
  });

  let remaining = safeDiscount - shares.reduce((sum, s) => sum + s.base, 0);
  const ordered = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const share of ordered) {
    if (remaining <= 0) break;
    if (share.base < share.max) {
      share.base += 1;
      remaining -= 1;
    }
  }

  return shares.map((s) => s.base);
}

/**
 * Computes line-level and bill-level GST strictly AFTER applying discount.
 * - Composition scheme: Bill of Supply, zero tax charged to customer.
 * - Regular GST + inclusive: back-calculates taxable value from discounted gross total.
 * - Regular GST + exclusive: adds CGST + SGST on top of discounted taxable value.
 * - Final bill rounds to nearest ₹1 with round_off_paise shown separately.
 */
export function calculateBillTax(params: {
  lines: readonly TaxLineInput[];
  billDiscountPaise: Paise;
  gstMode: GstMode;
  priceTaxMode: PriceTaxMode;
}): BillTaxSummary {
  const subtotalPaise = params.lines.reduce((sum, line) => sum + Math.max(0, line.lineSubtotalPaise), 0);
  const discountPaise = Math.min(Math.max(0, params.billDiscountPaise), subtotalPaise);
  const allocatedDiscounts = allocateDiscountProportionally(
    params.lines.map((l) => l.lineSubtotalPaise),
    discountPaise
  );

  const lineResults: TaxLineResult[] = params.lines.map((line, idx) => {
    const lineSubtotal = Math.max(0, line.lineSubtotalPaise);
    const lineDiscount = allocatedDiscounts[idx] ?? 0;
    const discounted = lineSubtotal - lineDiscount;

    if (params.gstMode === "composition" || line.taxRateBps <= 0) {
      return {
        id: line.id,
        lineSubtotalPaise: lineSubtotal,
        lineDiscountPaise: lineDiscount,
        lineTaxablePaise: discounted,
        lineCgstPaise: 0,
        lineSgstPaise: 0,
        lineTotalPaise: discounted,
      };
    }

    if (params.priceTaxMode === "inclusive") {
      // Back-calculate taxable value from tax-inclusive discounted gross
      const denom = 10000 + line.taxRateBps;
      const taxable = Math.floor((discounted * 10000 + Math.floor(denom / 2)) / denom);
      const totalTax = Math.max(0, discounted - taxable);
      const cgst = Math.floor(totalTax / 2);
      const sgst = totalTax - cgst;
      return {
        id: line.id,
        lineSubtotalPaise: lineSubtotal,
        lineDiscountPaise: lineDiscount,
        lineTaxablePaise: taxable,
        lineCgstPaise: cgst,
        lineSgstPaise: sgst,
        lineTotalPaise: discounted,
      };
    }

    // Regular GST + tax-exclusive pricing
    const halfRateBps = line.taxRateBps / 2;
    const cgst = Math.floor((discounted * halfRateBps + 5000) / 10000);
    const sgst = Math.floor((discounted * line.taxRateBps + 5000) / 10000) - cgst;
    return {
      id: line.id,
      lineSubtotalPaise: lineSubtotal,
      lineDiscountPaise: lineDiscount,
      lineTaxablePaise: discounted,
      lineCgstPaise: cgst,
      lineSgstPaise: sgst,
      lineTotalPaise: discounted + cgst + sgst,
    };
  });

  const taxablePaise = lineResults.reduce((s, l) => s + l.lineTaxablePaise, 0);
  const cgstPaise = lineResults.reduce((s, l) => s + l.lineCgstPaise, 0);
  const sgstPaise = lineResults.reduce((s, l) => s + l.lineSgstPaise, 0);
  const preRoundTotal = lineResults.reduce((s, l) => s + l.lineTotalPaise, 0);
  const { roundedPaise, roundOffPaise } = roundToNearestRupee(preRoundTotal);

  return {
    subtotalPaise,
    discountPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    roundOffPaise,
    totalPaise: roundedPaise,
    lines: lineResults,
  };
}
