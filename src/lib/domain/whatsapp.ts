import { formatInr, type Paise } from "./money";
import type { GstMode } from "@/lib/types/domain";

export interface BillForWhatsApp {
  shopName: string;
  gstin?: string | null;
  gstMode: GstMode;
  billNumber: string;
  dateFormatted: string;
  tokenNumber: number;
  lines: Array<{ name: string; size?: string | null; qty: number; lineTotalPaise: Paise }>;
  subtotalPaise: Paise;
  discountLabel?: string | null;
  discountPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
  stickerCount?: number | null;
  boardSize?: number;
}

export function normalizeIndianPhoneForWa(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return null;
}

export function buildWhatsAppBillText(bill: BillForWhatsApp): string {
  const docTitle = bill.gstMode === "regular" ? "TAX INVOICE" : "BILL OF SUPPLY";
  const lines = [
    `*${bill.shopName}*`,
    `${docTitle}${bill.gstin ? ` | GSTIN: ${bill.gstin}` : ""}`,
    `Bill: ${bill.billNumber} | Token #${bill.tokenNumber}`,
    `Date: ${bill.dateFormatted}`,
    "---",
    ...bill.lines.map(
      (l) =>
        `${l.qty}x ${l.name}${l.size ? ` (${l.size})` : ""} - ${formatInr(l.lineTotalPaise)}`
    ),
    "---",
    `Subtotal: ${formatInr(bill.subtotalPaise, { showZeroDecimals: true })}`,
  ];

  if (bill.discountPaise > 0) {
    lines.push(
      `Discount${bill.discountLabel ? ` (${bill.discountLabel})` : ""}: -${formatInr(
        bill.discountPaise,
        { showZeroDecimals: true }
      )}`
    );
  }
  if (bill.gstMode === "regular" && (bill.cgstPaise > 0 || bill.sgstPaise > 0)) {
    lines.push(`CGST: ${formatInr(bill.cgstPaise, { showZeroDecimals: true })}`);
    lines.push(`SGST: ${formatInr(bill.sgstPaise, { showZeroDecimals: true })}`);
  }
  if (bill.roundOffPaise !== 0) {
    lines.push(`Round-off: ${formatInr(bill.roundOffPaise, { showZeroDecimals: true })}`);
  }
  lines.push(`*Total Paid: ${formatInr(bill.totalPaise, { showZeroDecimals: true })}*`);

  if (bill.stickerCount != null && bill.boardSize) {
    lines.push(`Stickers: ${bill.stickerCount}/${bill.boardSize}`);
  }
  lines.push("Thank you for visiting!");
  return lines.join("\n");
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  const normalized = normalizeIndianPhoneForWa(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function interpolateTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(vars[key] ?? ""));
}
