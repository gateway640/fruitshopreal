"use client";

import { CheckCircle2, MessageCircle, Printer, Star, X } from "lucide-react";
import { BrandBanner } from "@/components/shared/BrandLogo";
import { formatInr } from "@/lib/domain/money";
import type { BillLineRecord, BillRecord, ShopSettingsRecord } from "@/lib/types/domain";

interface InvoiceSlipProps {
  bill: BillRecord;
  lines: BillLineRecord[];
  settings: ShopSettingsRecord | null;
  stickerCount?: number | null;
  waUrl?: string | null;
  onMarkWaOpened?: () => void;
  onClose: () => void;
  closeLabel?: string;
}

export function InvoiceSlipModal({
  bill,
  lines,
  settings,
  stickerCount,
  waUrl,
  onMarkWaOpened,
  onClose,
  closeLabel = "New Bill",
}: InvoiceSlipProps) {
  const boardSize = settings?.sticker_board_size ?? 10;
  const totalQty = lines.reduce((s, l) => s + l.quantity, 0);
  const dt = new Date(bill.paid_at);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-pos-ink/65 p-4 backdrop-blur-[2px] print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[380px] rounded-[16px] border border-pos-border bg-white shadow-2xl print:max-w-full print:rounded-none print:border-none print:shadow-none">
        {/* Top confirmation bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between rounded-t-[16px] border-b border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span className="text-sm font-extrabold">Bill Ready · Token #{bill.token_number}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-pos-border bg-white text-pos-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Printable Thermal Invoice Slip */}
        <div className="p-5 font-mono text-xs text-gray-900 print:p-2">
          {/* Shop Header */}
          <div className="border-b-2 border-dashed border-gray-300 pb-3 text-center">
            <div className="mx-auto mb-2 w-full max-w-[240px] overflow-hidden rounded-lg bg-[#FBD834] px-2 py-1.5 print:border print:border-emerald-700">
              <BrandBanner alt={bill.shop_name_snapshot} />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-gray-900">
              {bill.shop_name_snapshot}
            </h2>
            {settings?.tagline && (
              <p className="text-[11px] text-gray-600">{settings.tagline}</p>
            )}
            {(settings?.address_line || settings?.city) && (
              <p className="text-[10px] text-gray-500">
                {[settings.address_line, settings.city, settings.pincode].filter(Boolean).join(", ")}
              </p>
            )}
            {(settings?.contact_phone || settings?.whatsapp_phone) && (
              <p className="text-[11px] font-semibold text-gray-700">
                Ph: {settings.contact_phone || settings.whatsapp_phone}
              </p>
            )}
            {bill.shop_gstin_snapshot && (
              <p className="text-[10px] font-semibold text-gray-600">
                GSTIN: {bill.shop_gstin_snapshot}
              </p>
            )}
            <div className="mt-2 inline-block rounded border border-gray-300 bg-gray-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest">
              {bill.gst_mode === "regular" ? "Tax Invoice" : "Invoice Slip"}
            </div>
          </div>

          {/* Token & Bill Metadata */}
          <div className="mt-3 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
            <div>
              <p className="text-[10px] uppercase text-gray-500">Bill No.</p>
              <p className="text-xs font-black tabular-nums">{bill.bill_number}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase text-gray-500">Token</p>
              <p className="text-lg font-black leading-none tabular-nums">#{bill.token_number}</p>
            </div>
          </div>

          <div className="mt-2.5 space-y-1 border-b border-dashed border-gray-300 pb-2.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-gray-500">Date &amp; Time</span>
              <span className="font-semibold tabular-nums">
                {dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} ·{" "}
                {dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Customer</span>
              <span className="font-bold">
                {bill.customer_name_snapshot ?? "Walk-in"}
                {bill.customer_phone_snapshot ? ` (${bill.customer_phone_snapshot})` : ""}
              </span>
            </div>
          </div>

          {/* Itemized Table */}
          <div className="mt-2.5 border-b border-dashed border-gray-300 pb-2.5">
            <div className="grid grid-cols-[1fr_44px_32px_56px] gap-1 pb-1.5 text-[10px] font-black uppercase text-gray-500">
              <span>Item</span>
              <span className="text-right">Rate</span>
              <span className="text-center">Qty</span>
              <span className="text-right">Amt</span>
            </div>
            <ul className="space-y-1.5">
              {lines.map((l) => {
                const unitPrice = Math.round(l.line_total_paise / Math.max(1, l.quantity));
                return (
                  <li
                    key={l.id}
                    className="grid grid-cols-[1fr_44px_32px_56px] items-start gap-1 text-[11px]"
                  >
                    <span className="pr-1 font-bold leading-tight text-gray-900">
                      {l.item_name_snapshot}
                    </span>
                    <span className="text-right text-gray-600 tabular-nums">
                      {formatInr(unitPrice)}
                    </span>
                    <span className="text-center font-semibold tabular-nums">×{l.quantity}</span>
                    <span className="text-right font-extrabold tabular-nums">
                      {formatInr(l.line_total_paise, { showZeroDecimals: true })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Totals */}
          <div className="mt-2.5 space-y-1 border-b-2 border-dashed border-gray-300 pb-3 text-[11px] tabular-nums">
            <div className="flex justify-between text-gray-600">
              <span>Items ({totalQty})</span>
              <span>{formatInr(bill.subtotal_paise, { showZeroDecimals: true })}</span>
            </div>
            {bill.discount_paise > 0 && (
              <div className="flex justify-between font-bold text-emerald-700">
                <span>{bill.discount_label_snapshot ?? "Discount"}</span>
                <span>-{formatInr(bill.discount_paise, { showZeroDecimals: true })}</span>
              </div>
            )}
            {bill.gst_mode === "regular" && (
              <>
                <div className="flex justify-between text-gray-600">
                  <span>CGST</span>
                  <span>{formatInr(bill.cgst_paise, { showZeroDecimals: true })}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>SGST</span>
                  <span>{formatInr(bill.sgst_paise, { showZeroDecimals: true })}</span>
                </div>
              </>
            )}
            {bill.round_off_paise !== 0 && (
              <div className="flex justify-between text-gray-600">
                <span>Round-off</span>
                <span>{formatInr(bill.round_off_paise, { showZeroDecimals: true })}</span>
              </div>
            )}
            <div className="mt-1.5 flex items-baseline justify-between border-t border-gray-200 pt-2 text-base font-black text-gray-900">
              <span>GRAND TOTAL</span>
              <span className="text-xl">{formatInr(bill.total_paise, { showZeroDecimals: true })}</span>
            </div>
          </div>

          {/* Loyalty Stamp Card Progress */}
          {stickerCount != null && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-center">
              <p className="text-[11px] font-extrabold text-amber-900">
                FREE JUICE STAMPS: {stickerCount} / {boardSize}
              </p>
              <div className="mt-1.5 flex justify-center gap-1">
                {Array.from({ length: boardSize }).map((_, i) => (
                  <span
                    key={i}
                    className={`flex h-4 w-4 items-center justify-center rounded-full border text-[8px] ${
                      i < stickerCount
                        ? "border-amber-500 bg-amber-400 text-white"
                        : "border-amber-300 bg-white text-amber-300"
                    }`}
                  >
                    {i < stickerCount ? <Star className="h-2.5 w-2.5 fill-white" /> : ""}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[10px] font-semibold text-amber-800">
                {stickerCount >= boardSize
                  ? "🎉 Free Juice Unlocked!"
                  : `${boardSize - stickerCount} more for 1 Free Juice!`}
              </p>
            </div>
          )}

          <div className="mt-3 text-center">
            <p className="text-[11px] font-bold text-gray-800">Thank you! Visit Again!</p>
            <p className="text-[9px] text-gray-400 mt-0.5">Freshly Pressed · No Preservatives</p>
          </div>
        </div>

        {/* Action buttons (hidden when printing) */}
        <div className="no-print flex flex-col gap-2 rounded-b-[16px] border-t border-pos-border bg-pos-bg p-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-pos-ink text-sm font-extrabold text-white"
            >
              <Printer className="h-4 w-4" />
              Print Slip
            </button>
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onMarkWaOpened}
                className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-pos-primary text-sm font-extrabold text-white"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex h-12 items-center justify-center rounded-[10px] border border-pos-border bg-white text-sm font-extrabold text-pos-ink"
              >
                {closeLabel}
              </button>
            )}
          </div>
          {waUrl && (
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-[10px] border border-pos-border bg-white text-sm font-bold text-pos-ink"
            >
              {closeLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
