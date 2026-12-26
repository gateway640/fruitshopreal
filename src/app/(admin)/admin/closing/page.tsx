"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, IndianRupee, Lock, Plus } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { formatInr, rupeesToPaise } from "@/lib/domain/money";
import { getIstDateString } from "@/lib/domain/numbering";
import { getPosLocalDb } from "@/lib/offline/db";
import { addExpenseLocal, closeDayLocal } from "@/lib/offline/repository";
import type { DayClosingRecord, ExpenseRecord, PaymentRecord } from "@/lib/types/domain";

export default function AdminClosingPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const today = getIstDateString();
  const [openingCash, setOpeningCash] = useState("500");
  const [countedCash, setCountedCash] = useState("");

  const [expAmt, setExpAmt] = useState("");
  const [expCat, setExpCat] = useState("Ice");
  const [expNote, setExpNote] = useState("");

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [closings, setClosings] = useState<DayClosingRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, p, e, c] = await Promise.all([
      db.shop_settings.get(1),
      db.payments.where("business_date").equals(today).toArray(),
      db.expenses.where("business_date").equals(today).toArray(),
      db.day_closings.orderBy("business_date").reverse().toArray(),
    ]);
    if (s) setOpeningCash(String(s.opening_cash_default_paise / 100));
    setPayments(p);
    setExpenses(e);
    setClosings(c);
  }, [today]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const cashSales = payments
    .filter((p) => p.direction === "in" && p.method === "cash")
    .reduce((s, p) => s + p.amount_paise, 0);
  const upiSales = payments
    .filter((p) => p.direction === "in" && p.method === "upi")
    .reduce((s, p) => s + p.amount_paise, 0);
  const cashRefunds = payments
    .filter((p) => p.direction === "out" && p.method === "cash")
    .reduce((s, p) => s + p.amount_paise, 0);
  const cashExpenses = expenses
    .filter((e) => e.method === "cash")
    .reduce((s, e) => s + e.amount_paise, 0);

  const openingPaise = rupeesToPaise(Number(openingCash || 0));
  const expectedPaise = openingPaise + cashSales - cashRefunds - cashExpenses;
  const countedPaise = countedCash !== "" ? rupeesToPaise(Number(countedCash)) : null;
  const diffPaise = countedPaise !== null ? countedPaise - expectedPaise : null;
  const alreadyClosed = closings.some((c) => c.business_date === today);

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault();
    await addExpenseLocal({
      businessDate: today,
      category: expCat,
      amountPaise: rupeesToPaise(Number(expAmt)),
      method: "cash",
      note: expNote || expCat,
    });
    setExpAmt("");
    setExpNote("");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleCloseDay(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Close shop for ${today}?`)) return;
    try {
      await closeDayLocal({
        businessDate: today,
        openingCashPaise: openingPaise,
        countedCashPaise: rupeesToPaise(Number(countedCash || 0)),
        upiVerifiedNote: "Verified",
        notes: "",
      });
      setNotice(`Shop closed cleanly for ${today}!`);
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not close day.");
    }
  }

  return (
    <main className="p-4 sm:p-5 space-y-5">
      <div>
        <h1 className="text-xl font-black text-pos-ink">Day Close — {today}</h1>
        <p className="text-xs text-pos-muted">
          Count your money drawer at the end of the day and close the shop.
        </p>
      </div>

      {notice && (
        <p className="rounded-[10px] bg-pos-primary/10 px-3.5 py-2.5 text-xs font-bold text-pos-primary">
          {notice}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Money Calculation Form */}
        <form
          onSubmit={handleCloseDay}
          className="rounded-[18px] border border-pos-border bg-pos-surface p-5 space-y-4 shadow-sm"
        >
          <h2 className="flex items-center gap-2 text-base font-black text-pos-ink">
            <IndianRupee className="h-5 w-5 text-pos-primary" />
            Money Drawer Balance
          </h2>

          <div className="space-y-2.5 rounded-[14px] bg-pos-bg p-4 text-xs font-bold">
            <label className="flex items-center justify-between gap-2">
              <span className="text-pos-muted">1. Morning Money in Drawer (₹)</span>
              <input
                type="number"
                disabled={alreadyClosed}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="h-10 w-28 rounded-[8px] border border-pos-border bg-white px-2.5 text-right font-black tabular-nums"
              />
            </label>
            <div className="flex justify-between text-emerald-700">
              <span>2. Cash Sales Today (+)</span>
              <span className="tabular-nums text-sm font-black">{formatInr(cashSales, { showZeroDecimals: true })}</span>
            </div>
            <div className="flex justify-between text-rose-700">
              <span>3. Cash Expenses &amp; Refunds (−)</span>
              <span className="tabular-nums text-sm font-black">{formatInr(cashExpenses + cashRefunds, { showZeroDecimals: true })}</span>
            </div>
            <div className="flex justify-between border-t border-pos-border pt-3 text-base font-black text-pos-ink">
              <span>Expected Cash in Drawer</span>
              <span className="text-xl tabular-nums text-pos-primary">{formatInr(expectedPaise, { showZeroDecimals: true })}</span>
            </div>
            <div className="flex justify-between rounded-[8px] border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
              <span>UPI Sales (verify in UPI app)</span>
              <span className="tabular-nums text-sm font-black">{formatInr(upiSales, { showZeroDecimals: true })}</span>
            </div>
          </div>

          <label className="block rounded-[14px] border-2 border-pos-primary/40 bg-emerald-50/40 p-4">
            <span className="text-xs font-black text-pos-ink">
              4. Count Money in Drawer and Enter Here (₹)
            </span>
            <input
              required
              disabled={alreadyClosed}
              type="number"
              step="1"
              placeholder="e.g. 4500"
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              className="mt-2 h-12 w-full rounded-[10px] border border-pos-border bg-white px-3 text-2xl font-black tabular-nums"
            />
          </label>

          {diffPaise !== null && (
            <div
              className={`flex items-center gap-2 rounded-[12px] px-4 py-3 text-sm font-black tabular-nums ${
                diffPaise < 0 ? "bg-rose-100 text-rose-900" : "bg-emerald-100 text-emerald-900"
              }`}
            >
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              {diffPaise === 0
                ? "Exact Match! Money is 100% accurate."
                : diffPaise < 0
                  ? `Short by ${formatInr(Math.abs(diffPaise), { showZeroDecimals: true })}`
                  : `Extra ${formatInr(diffPaise, { showZeroDecimals: true })}`}
            </div>
          )}

          <button
            type="submit"
            disabled={alreadyClosed}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-pos-primary text-sm font-black text-white shadow-sm disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {alreadyClosed ? "Shop Already Closed Today" : "Close Today's Shop"}
          </button>
        </form>

        {/* Expenses / Money Spent */}
        <div className="space-y-4">
          <form
            onSubmit={handleExpense}
            className="rounded-[18px] border border-pos-border bg-pos-surface p-5 space-y-3 shadow-sm"
          >
            <h2 className="flex items-center gap-2 text-base font-black text-pos-ink">
              <Plus className="h-5 w-5 text-pos-primary" />
              Add Money Spent (Expenses)
            </h2>
            <p className="text-xs text-pos-muted">
              Did you pay for ice, cups, or fruits from the drawer? Record it here.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="h-11 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-black"
              >
                <option>Ice</option>
                <option>Cups &amp; Straws</option>
                <option>Fruits</option>
                <option>Cleaning</option>
                <option>Other</option>
              </select>
              <input
                required
                type="number"
                step="1"
                placeholder="Amount ₹"
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className="h-11 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-black tabular-nums"
              />
            </div>
            <input
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              placeholder="Note (optional)"
              className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs"
            />
            <button
              type="submit"
              className="h-11 w-full rounded-[10px] bg-pos-ink text-xs font-black text-white"
            >
              Save Money Spent
            </button>
          </form>

          <section className="rounded-[18px] border border-pos-border bg-pos-surface p-5 shadow-sm">
            <h3 className="text-sm font-black text-pos-ink mb-2">
              Money Spent Today ({expenses.length})
            </h3>
            {expenses.length === 0 ? (
              <p className="py-4 text-center text-xs text-pos-muted">No expenses recorded today.</p>
            ) : (
              <ul className="divide-y divide-pos-border text-xs">
                {expenses.map((ex) => (
                  <li key={ex.id} className="flex justify-between py-2.5 tabular-nums">
                    <span className="font-bold">
                      {ex.category} {ex.note && ex.note !== ex.category ? `· ${ex.note}` : ""}
                    </span>
                    <span className="font-black text-pos-danger">−{formatInr(ex.amount_paise)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* History */}
      {closings.length > 0 && (
        <section className="rounded-[18px] border border-pos-border bg-pos-surface overflow-hidden shadow-sm">
          <div className="border-b border-pos-border bg-pos-bg px-5 py-3 text-sm font-black text-pos-ink">
            Past Closed Days
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-pos-bg text-[11px] uppercase text-pos-muted font-bold">
              <tr>
                <th className="px-5 py-2.5">Date</th>
                <th className="px-5 py-2.5 text-right">Expected</th>
                <th className="px-5 py-2.5 text-right">Counted</th>
                <th className="px-5 py-2.5 text-right">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pos-border">
              {closings.slice(0, 10).map((c) => (
                <tr key={c.id} className="tabular-nums">
                  <td className="px-5 py-2.5 font-bold">{c.business_date}</td>
                  <td className="px-5 py-2.5 text-right">{formatInr(c.expected_cash_paise)}</td>
                  <td className="px-5 py-2.5 text-right font-black">{formatInr(c.counted_cash_paise)}</td>
                  <td
                    className={`px-5 py-2.5 text-right font-black ${
                      c.difference_paise < 0 ? "text-pos-danger" : "text-pos-primary"
                    }`}
                  >
                    {formatInr(c.difference_paise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
