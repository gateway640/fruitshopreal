/**
 * Indian Financial Year (April–March) bill numbering & IST daily token utilities.
 * GST rule: invoice numbers must be consecutive per FY and at most 16 characters.
 */

const IST_TIMEZONE = "Asia/Kolkata";

export function getIstDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getIstHour(date: Date = new Date()): number {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    hour12: false,
  }).format(date);
  return Number.parseInt(formatted, 10) % 24;
}

/**
 * Returns Indian Financial Year label for an IST business date, e.g., "2026-27".
 * April 2026 through March 2027 -> "2026-27".
 */
export function getIndianFinancialYear(businessDate: string): string {
  const [yStr, mStr] = businessDate.split("-");
  const year = Number.parseInt(yStr ?? "2026", 10);
  const month = Number.parseInt(mStr ?? "1", 10);
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endShort}`;
}

/**
 * Builds a GST-compliant bill number <= 16 chars, e.g. "FJ2627-00001" (12 chars).
 */
export function formatBillNumber(prefix: string, financialYear: string, seq: number): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "FJ";
  const [startStr = "2026", endShort = "27"] = financialYear.split("-");
  const fyCompact = `${startStr.slice(-2)}${endShort.padStart(2, "0")}`;
  const seqWidth = Math.max(5, String(seq).length);
  const candidate = `${safePrefix}${fyCompact}-${String(seq).padStart(seqWidth, "0")}`;
  if (candidate.length > 16) {
    // Fallback without hyphen to stay strictly <= 16 characters
    const compact = `${safePrefix.slice(0, 4)}${fyCompact}${String(seq).padStart(5, "0")}`;
    return compact.slice(0, 16);
  }
  return candidate;
}

export function getNextBillAndToken(params: {
  prefix: string;
  now?: Date;
  lastBillSeq: number;
  lastTokenDate: string | null;
  lastTokenNumber: number;
}) {
  const businessDate = getIstDateString(params.now);
  const financialYear = getIndianFinancialYear(businessDate);
  const billSeq = params.lastBillSeq + 1;
  const billNumber = formatBillNumber(params.prefix, financialYear, billSeq);
  const tokenNumber = params.lastTokenDate === businessDate ? params.lastTokenNumber + 1 : 1;
  return { businessDate, financialYear, billSeq, billNumber, tokenNumber };
}

export function resolveBillCollisionNumbers(params: {
  prefix: string;
  financialYear: string;
  desiredSeq: number;
  desiredToken: number;
  maxExistingSeqInFy: number;
  counterSeqInFy: number;
  maxExistingTokenOnDate: number;
  hasBillNumberOrSeqConflict: boolean;
  hasTokenConflict: boolean;
}): { billSeq: number; billNumber: string; tokenNumber: number; changed: boolean } {
  const highestSeq = Math.max(0, params.maxExistingSeqInFy, params.counterSeqInFy);
  const billSeq = params.hasBillNumberOrSeqConflict ? highestSeq + 1 : params.desiredSeq;
  const billNumber = formatBillNumber(params.prefix, params.financialYear, billSeq);
  const tokenNumber = params.hasTokenConflict
    ? Math.max(0, params.maxExistingTokenOnDate) + 1
    : params.desiredToken;
  const changed = params.hasBillNumberOrSeqConflict || params.hasTokenConflict;
  return { billSeq, billNumber, tokenNumber, changed };
}
