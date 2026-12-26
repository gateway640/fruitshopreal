"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const openingEditedRef = useRef(false);

  const [expAmt, setExpAmt] = useState("");
  const [expCat, setExpCat] = useState("Ice");
  const [expMethod, setExpMethod] = useState<"cash" | "upi">("cash");
  const [expNote, setExpNote] = useState("");

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [closings, setClosings] = useState<DayClosingRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, p, e, c] = await Promise.all([
      db.shop_settings.get(1),
      db.payments.where("business_date").equals(today).toArray(),
      db.expenses.where("business_date").equals(today).toArray(),
      db.day_closings.orderBy("business_date").reverse().toArray(),
    ]);
    if (s && !openingEditedRef.current) {
      setOpeningCash(String(s.opening_cash_default_paise / 100));
    }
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
  const todayClosing = closings.find((c) => c.business_date === today) ?? null;
  const alreadyClosed = Boolean(todayClosing);

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const amt = Number(expAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg("Enter an expense amount above ₹0.");
      return;
    }
    await addExpenseLocal({
      businessDate: today,
      category: expCat,
      amountPaise: rupeesToPaise(amt),
      method: expMethod,
      note: expNote || expCat,
    });
    setExpAmt("");
    setExpNote("");
    setNotice("Expense recorded.");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleCloseDay(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!window.confirm(`Close shop for ${today}? Closed days are locked and kept permanently.`)) return;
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
      setErrorMsg(err instanceof Error ? err.message : "Could not close day.");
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
      {errorMsg && (
        <p className="rounded-[10px] bg-pos-danger-bg px-3.5 py-2.5 text-xs font-bold text-pos-danger">
          {errorMsg}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Money Calculation Form OR Locked Closed Summary */}
        {todayClosing ? (
          <section className="rounded-[18px] border-2 border-emerald-300 bg-emerald-50/40 p-5 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-emerald-800">
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              <h2 className="text-lg font-black">Today&apos;s Shop Is Closed</h2>
            </div>
            <div className="space-y-2 rounded-[12px] border border-emerald-200 bg-white p-4 text-xs font-bold tabular-nums">
              <div className="flex justify-between"><span className="text-pos-muted">Opening Cash</span><span>{formatInr(todayClosing.opening_cash_paise, { showZeroDecimals: true })}</span></div>
              <div className="flex justify-between text-emerald-700"><span>Cash Sales</span><span>+{formatInr(todayClosing.cash_sales_paise, { showZeroDecimals: true })}</span></div>
              <div className="flex justify-between text-rose-700"><span>Cash Expenses &amp; Refunds</span><span>−{formatInr(todayClosing.cash_expenses_paise + todayClosing.cash_refunds_paise, { showZeroDecimals: true })}</span></div>
              <div className="flex justify-between border-t border-pos-border pt-2 text-sm"><span>Expected Cash</span><span>{formatInr(todayClosing.expected_cash_paise, { showZeroDecimals: true })}</span></div>
              <div className="flex justify-between text-sm"><span>Counted Cash</span><span>{formatInr(todayClosing.counted_cash_paise, { showZeroDecimals: true })}</span></div>
              <div className={`flex justify-between text-sm ${todayClosing.difference_paise < 0 ? "text-pos-danger" : "text-emerald-700"}`}>
                <span>Difference</span><span>{formatInr(todayClosing.difference_paise, { showZeroDecimals: true })}</span>
              </div>
              <div className="flex justify-between border-t border-pos-border pt-2 text-sky-800">
                <span>UPI Sales</span><span>{formatInr(todayClosing.upi_sales_paise, { showZeroDecimals: true })}</span>
              </div>
            </div>
          </section>
        ) : (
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
                onChange={(e) => {
                  openingEditedRef.current = true;
                  setOpeningCash(e.target.value);
                }}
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
        )}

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
              Only Cash expenses reduce expected cash in the drawer.
            </p>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="h-11 rounded-[10px] border border-pos-border bg-pos-bg px-2.5 text-xs font-black"
              >
                <option>Ice</option>
                <option>Cups &amp; Straws</option>
                <option>Fruits</option>
                <option>Cleaning</option>
                <option>Other</option>
              </select>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as "cash" | "upi")}
                className="h-11 rounded-[10px] border border-pos-border bg-pos-bg px-2.5 text-xs font-black"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
              <input
                required
                type="number"
                min="1"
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
                      <span className="ml-2 rounded bg-pos-bg px-1.5 py-0.5 text-[10px] uppercase text-pos-muted">
                        {ex.method}
                      </span>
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
