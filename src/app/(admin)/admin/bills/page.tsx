"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ban, MessageCircle, Printer, Search, X } from "lucide-react";
import { InvoiceSlipModal } from "@/components/admin/InvoiceSlip";
import { usePos } from "@/components/admin/PosProvider";
import { formatInr } from "@/lib/domain/money";
import { buildWhatsAppBillText, buildWhatsAppUrl } from "@/lib/domain/whatsapp";
import { getPosLocalDb } from "@/lib/offline/db";
import { cancelBillAtomic, updateBillWhatsappStatusLocal } from "@/lib/offline/repository";
import type { BillLineRecord, BillRecord, CustomerRecord, PaymentRecord, ShopSettingsRecord } from "@/lib/types/domain";

export default function AdminBillsPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [settings, setSettings] = useState<ShopSettingsRecord | null>(null);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [lines, setLines] = useState<BillLineRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "wa_pending" | "cancelled">("all");
  const [inspectBill, setInspectBill] = useState<BillRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BillRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [juiceMade, setJuiceMade] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, b, l, p, c] = await Promise.all([
      db.shop_settings.get(1),
      db.bills.orderBy("paid_at").reverse().toArray(),
      db.bill_lines.toArray(),
      db.payments.toArray(),
      db.customers.toArray(),
    ]);
    setSettings(s ?? null);
    setBills(b);
    setLines(l);
    setPayments(p);
    setCustomers(c);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      if (filter === "wa_pending" && b.whatsapp_status !== "pending") return false;
      if (filter === "cancelled" && b.status !== "cancelled") return false;
      if (
        q &&
        !b.bill_number.toLowerCase().includes(q) &&
        !(b.customer_name_snapshot ?? "").toLowerCase().includes(q) &&
        !(b.customer_phone_snapshot ?? "").includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bills, search, filter]);

  function getWaHref(bill: BillRecord) {
    const billLines = lines.filter((l) => l.bill_id === bill.id);
    const cust = bill.customer_id ? customers.find((c) => c.id === bill.customer_id) : undefined;
    const text = buildWhatsAppBillText({
      shopName: bill.shop_name_snapshot,
      gstin: bill.shop_gstin_snapshot,
      gstMode: bill.gst_mode,
      billNumber: bill.bill_number,
      dateFormatted: new Date(bill.paid_at).toLocaleString("en-IN"),
      tokenNumber: bill.token_number,
      lines: billLines.map((l) => ({
        name: l.item_name_snapshot,
        size: l.size_name_snapshot,
        qty: l.quantity,
        lineTotalPaise: l.line_total_paise,
      })),
      subtotalPaise: bill.subtotal_paise,
      discountLabel: bill.discount_label_snapshot,
      discountPaise: bill.discount_paise,
      cgstPaise: bill.cgst_paise,
      sgstPaise: bill.sgst_paise,
      roundOffPaise: bill.round_off_paise,
      totalPaise: bill.total_paise,
      stickerCount: cust ? cust.current_stickers : null,
      boardSize: settings?.sticker_board_size ?? 10,
    });
    return buildWhatsAppUrl(bill.customer_phone_snapshot, text);
  }

  const paymentByBillId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of payments) {
      if (p.direction === "in") map.set(p.bill_id, p.method);
    }
    return map;
  }, [payments]);

  const paidCount = bills.filter((b) => b.status === "paid").length;
  const cancelledCount = bills.filter((b) => b.status === "cancelled").length;
  const waPendingCount = bills.filter((b) => b.status === "paid" && b.whatsapp_status === "pending").length;

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await cancelBillAtomic({
        billId: cancelTarget.id,
        reason: cancelReason,
        juiceAlreadyMade: juiceMade,
      });
      setFeedback(
        res.flaggedReview
          ? `Bill ${cancelTarget.bill_number} cancelled. Note: a reward earned from this bill was already used and is flagged for review.`
          : `Bill ${cancelTarget.bill_number} cancelled; sticker and stock entries reversed.`
      );
      setCancelTarget(null);
      setCancelReason("");
      setJuiceMade(false);
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cancel failed.");
    }
  }

  return (
    <main className="flex min-h-dvh flex-col p-4">
      <header className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link href="/admin" className="inline-flex h-10 items-center gap-1 rounded-[10px] border border-pos-border bg-pos-surface px-3 text-xs font-semibold">
            <ArrowLeft className="h-4 w-4" />
            Billing
          </Link>
          <h1 className="text-lg font-bold text-pos-ink">Bill History</h1>
        </div>
        <div className="flex items-center gap-2">
          {(["all", "wa_pending", "cancelled"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={[
                "h-10 rounded-[10px] border px-3 text-xs font-semibold",
                filter === f ? "border-pos-primary bg-pos-primary text-white" : "border-pos-border bg-pos-surface",
              ].join(" ")}
            >
              {f === "all" ? "All" : f === "wa_pending" ? "WA Pending" : "Cancelled"}
            </button>
          ))}
        </div>
      </header>

      {feedback && (
        <div className="mb-3 flex items-center justify-between rounded-[10px] border border-pos-primary/30 bg-pos-primary/10 px-3 py-2 text-xs font-semibold text-pos-primary">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}
      {errorMsg && (
        <div className="mb-3 flex items-center justify-between rounded-[10px] border border-pos-danger/30 bg-pos-danger-bg px-3 py-2 text-xs font-semibold text-pos-danger">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="no-print mb-3 flex flex-wrap gap-2 text-xs font-bold">
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5 text-pos-ink">Paid: {paidCount}</span>
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5 text-pos-danger">Cancelled: {cancelledCount}</span>
        <span className="rounded-lg border border-pos-warning/40 bg-pos-warning-bg px-3 py-1.5 text-pos-warning">WA Pending: {waPendingCount}</span>
      </div>

      <div className="no-print relative mb-3 max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-pos-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search bill #, name, or phone..."
          className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-surface pr-3 pl-9 text-xs"
        />
      </div>

      <div className="no-print overflow-x-auto rounded-[10px] border border-pos-border bg-pos-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-pos-border bg-pos-bg text-[11px] font-semibold uppercase text-pos-muted">
            <tr>
              <th className="px-3 py-2.5">Bill #</th>
              <th className="px-3 py-2.5">Date / Token</th>
              <th className="px-3 py-2.5">Customer</th>
              <th className="px-3 py-2.5 text-right">Total</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pos-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-pos-muted">No bills found.</td>
              </tr>
            ) : (
              filtered.map((b) => {
                const wa = getWaHref(b);
                return (
                  <tr key={b.id} className="hover:bg-pos-bg/60">
                    <td className="px-3 py-2.5 font-semibold tabular-nums">
                      <button type="button" onClick={() => setInspectBill(b)} className="text-pos-primary underline">
                        {b.bill_number}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-pos-muted tabular-nums">
                      {b.business_date} · #{b.token_number}
                    </td>
                    <td className="px-3 py-2.5">{b.customer_name_snapshot ?? "Walk-in"}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                      <span>{formatInr(b.total_paise, { showZeroDecimals: true })}</span>
                      {paymentByBillId.get(b.id) && (
                        <span className="ml-1.5 rounded bg-pos-bg px-1.5 py-0.5 text-[9px] font-bold uppercase text-pos-muted">
                          {paymentByBillId.get(b.id)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={[
                          "rounded px-2 py-0.5 text-[10px] font-bold uppercase",
                          b.status === "paid" ? "bg-pos-primary/10 text-pos-primary" : "bg-pos-danger-bg text-pos-danger",
                        ].join(" ")}
                      >
                        {b.status}
                      </span>
                      {b.cancel_flagged_review && (
                        <span className="ml-1 rounded bg-pos-warning-bg px-1.5 py-0.5 text-[10px] font-bold text-pos-warning">
                          Review
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectBill(b)}
                          className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-pos-border bg-pos-bg px-2.5 font-semibold text-pos-ink"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Slip
                        </button>
                        {wa && b.status === "paid" && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={async () => {
                              await updateBillWhatsappStatusLocal(b.id, "opened");
                              await refreshSyncStatus();
                              void triggerSync();
                              void load();
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-pos-primary/30 bg-pos-primary/10 px-2.5 font-semibold text-pos-primary"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WA
                          </a>
                        )}
                        {b.status === "paid" && b.whatsapp_status === "pending" && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateBillWhatsappStatusLocal(b.id, "skipped");
                              await refreshSyncStatus();
                              void triggerSync();
                              void load();
                            }}
                            className="inline-flex h-9 items-center rounded-[8px] border border-pos-border bg-pos-bg px-2 text-[10px] font-bold text-pos-muted"
                          >
                            Skip
                          </button>
                        )}
                        {b.status === "paid" && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(b)}
                            className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-pos-danger/30 bg-pos-danger-bg px-2.5 font-semibold text-pos-danger"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect / Print Invoice Slip Modal */}
      {inspectBill && (
        <InvoiceSlipModal
          bill={inspectBill}
          lines={lines.filter((l) => l.bill_id === inspectBill.id)}
          settings={settings}
          stickerCount={
            inspectBill.customer_id
              ? customers.find((c) => c.id === inspectBill.customer_id)?.current_stickers ?? null
              : null
          }
          waUrl={inspectBill.status === "paid" ? getWaHref(inspectBill) : null}
          onMarkWaOpened={async () => {
            await updateBillWhatsappStatusLocal(inspectBill.id, "opened");
            await refreshSyncStatus();
            void triggerSync();
            void load();
          }}
          onClose={() => setInspectBill(null)}
          closeLabel="Close"
        />
      )}

      {/* Cancel Bill Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleConfirmCancel} className="w-full max-w-sm rounded-[12px] border border-pos-border bg-pos-surface p-5">
            <h2 className="text-base font-bold text-pos-danger">Cancel {cancelTarget.bill_number}</h2>
            <p className="mt-1 text-xs text-pos-muted">
              Bills are never deleted. This reverses the sticker, restores coupon/reward, and adjusts stock.
            </p>
            <label className="mt-3 flex flex-col gap-1 text-xs font-semibold">
              Reason (required)
              <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Billed mango instead of banana" className="h-11 rounded-[10px] border border-pos-border px-3 text-xs" />
            </label>
            <label className="mt-3 flex items-center gap-2 rounded-[8px] bg-pos-bg p-2.5 text-xs font-semibold">
              <input type="checkbox" checked={juiceMade} onChange={(e) => setJuiceMade(e.target.checked)} className="h-4 w-4" />
              Juice was already made (record ingredients as waste)
            </label>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="h-11 rounded-[10px] border border-pos-border text-xs font-bold">Keep bill</button>
              <button type="submit" className="h-11 rounded-[10px] bg-pos-danger text-xs font-bold text-white">Confirm cancel</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
