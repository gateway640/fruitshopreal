"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  Clock,
  Download,
  IndianRupee,
  Receipt,
  TrendingUp,
} from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { JuiceVisual } from "@/components/shared/JuiceVisual";
import { formatInr } from "@/lib/domain/money";
import { getIstDateString, getIstHour } from "@/lib/domain/numbering";
import { getPosLocalDb } from "@/lib/offline/db";
import type { BillLineRecord, BillRecord, PaymentRecord, ReferralRecord, StockMovementRecord } from "@/lib/types/domain";

function formatHour(hr: number) {
  if (hr === 0) return "12 AM";
  if (hr < 12) return `${hr} AM`;
  if (hr === 12) return "12 PM";
  return `${hr - 12} PM`;
}

export default function AdminReportsPage() {
  const { ready, dataRevision } = usePos();
  const [range, setRange] = useState<"today" | "week" | "month" | "all">("today");
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [lines, setLines] = useState<BillLineRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [loadedAtMs, setLoadedAtMs] = useState(0);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [b, l, p, rf, m] = await Promise.all([
      db.bills.toArray(),
      db.bill_lines.toArray(),
      db.payments.toArray(),
      db.referrals.toArray(),
      db.stock_movements.toArray(),
    ]);
    setBills(b);
    setLines(l);
    setPayments(p);
    setReferrals(rf);
    setMovements(m);
    setLoadedAtMs(Date.now());
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const metrics = useMemo(() => {
    const nowMs = loadedAtMs;
    const today = nowMs > 0 ? getIstDateString(new Date(nowMs)) : getIstDateString();

    const inRange = (dateStr: string, mode: "current" | "previous" = "current") => {
      if (range === "all") return mode === "current";
      if (nowMs === 0) return false;
      const ms = new Date(`${dateStr}T00:00:00Z`).getTime();
      const dayMs = 86400000;

      if (range === "today") {
        if (mode === "current") return dateStr === today;
        const yesterday = getIstDateString(new Date(nowMs - dayMs));
        return dateStr === yesterday;
      }
      const days = range === "week" ? 7 : 30;
      if (mode === "current") {
        return nowMs - ms <= days * dayMs;
      }
      return nowMs - ms > days * dayMs && nowMs - ms <= days * 2 * dayMs;
    };

    const currentBills = bills.filter((b) => b.status === "paid" && inRange(b.business_date, "current"));
    const cancelledCount = bills.filter((b) => b.status === "cancelled" && inRange(b.business_date, "current")).length;
    const prevBills = bills.filter((b) => b.status === "paid" && inRange(b.business_date, "previous"));

    const currentBillIds = new Set(currentBills.map((b) => b.id));
    const totalSales = currentBills.reduce((s, b) => s + b.total_paise, 0);
    const prevSales = prevBills.reduce((s, b) => s + b.total_paise, 0);

    const growthPct =
      prevSales > 0 ? Math.round(((totalSales - prevSales) / prevSales) * 100) : totalSales > 0 ? 100 : 0;

    const totalCgst = currentBills.reduce((s, b) => s + b.cgst_paise, 0);
    const totalSgst = currentBills.reduce((s, b) => s + b.sgst_paise, 0);
    const totalDiscounts = currentBills.reduce((s, b) => s + b.discount_paise, 0);
    const cashSales = payments
      .filter((p) => currentBillIds.has(p.bill_id) && p.direction === "in" && p.method === "cash")
      .reduce((s, p) => s + p.amount_paise, 0);
    const upiSales = payments
      .filter((p) => currentBillIds.has(p.bill_id) && p.direction === "in" && p.method === "upi")
      .reduce((s, p) => s + p.amount_paise, 0);

    const itemStats = new Map<string, { qty: number; rev: number; cogs: number }>();
    let totalCogs = 0;
    for (const l of lines) {
      if (!currentBillIds.has(l.bill_id)) continue;
      totalCogs += l.est_cogs_paise;
      const prev = itemStats.get(l.item_name_snapshot) ?? { qty: 0, rev: 0, cogs: 0 };
      itemStats.set(l.item_name_snapshot, {
        qty: prev.qty + l.quantity,
        rev: prev.rev + l.line_total_paise,
        cogs: prev.cogs + l.est_cogs_paise,
      });
    }

    const sortedItems = [...itemStats.entries()].sort((a, b) => b[1].qty - a[1].qty);
    const totalJuicesSold = sortedItems.reduce((sum, item) => sum + item[1].qty, 0);

    // Hourly Breakdown (Peak times)
    const hours = new Array<number>(24).fill(0);
    for (const b of currentBills) hours[getIstHour(new Date(b.paid_at))]! += 1;

    // Daily breakdown for Week/Month view
    const dailyMap = new Map<string, number>();
    for (const b of currentBills) {
      dailyMap.set(b.business_date, (dailyMap.get(b.business_date) ?? 0) + b.total_paise);
    }
    const recentDays = [...dailyMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    const wastagePaise = movements
      .filter((m) => m.movement_type === "wastage" && inRange(m.business_date, "current"))
      .reduce((s, m) => s + Math.abs(m.cost_delta_paise), 0);

    const grossProfit = totalSales - totalCgst - totalSgst - totalCogs - wastagePaise;
    const avgBill = currentBills.length ? Math.round(totalSales / currentBills.length) : 0;
    const referralsConverted = referrals.filter((r) => r.status === "converted" && r.converted_at && inRange(getIstDateString(new Date(r.converted_at)), "current")).length;

    return {
      billCount: currentBills.length,
      cancelledCount,
      prevBillCount: prevBills.length,
      totalSales,
      prevSales,
      growthPct,
      grossProfit,
      totalCgst,
      totalSgst,
      totalDiscounts,
      wastagePaise,
      referralsConverted,
      cashSales,
      upiSales,
      avgBill,
      totalJuicesSold,
      bestItems: sortedItems,
      hours,
      recentDays,
      paidBills: currentBills,
    };
  }, [bills, lines, payments, referrals, movements, range, loadedAtMs]);

  function exportCsv() {
    const methodByBill = new Map(payments.filter((p) => p.direction === "in").map((p) => [p.bill_id, p.method]));
    const rows = [
      ["Bill Number", "Date", "Token", "Customer", "Payment", "Discount (Rs)", "Total Amount (Rs)", "Status"],
      ...metrics.paidBills.map((b) => [
        b.bill_number,
        b.business_date,
        String(b.token_number),
        `"${(b.customer_name_snapshot ?? "Walk-in").replaceAll('"', '""')}"`,
        methodByBill.get(b.id) ?? "",
        (b.discount_paise / 100).toFixed(2),
        (b.total_paise / 100).toFixed(2),
        b.status,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fruitshop-sales-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const maxHour = Math.max(1, ...metrics.hours);
  const maxItemQty = Math.max(1, ...(metrics.bestItems.map(([, s]) => s.qty) || [1]));
  const maxDayVal = Math.max(1, ...(metrics.recentDays.map(([, amt]) => amt) || [1]));

  const rangeButtons = [
    { id: "today", label: "Today" },
    { id: "week", label: "This Week" },
    { id: "month", label: "This Month" },
    { id: "all", label: "All Time" },
  ] as const;

  return (
    <main className="p-4 sm:p-5 space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-pos-ink">Business Reports &amp; Analytics</h1>
          <p className="text-xs text-pos-muted">
            See how much you made, what juices sold the most, and busiest hours.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-[12px] border border-pos-border bg-pos-surface p-1 shadow-sm">
            {rangeButtons.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`h-9 rounded-[8px] px-3.5 text-xs font-black transition ${
                  range === r.id
                    ? "bg-pos-primary text-white shadow-sm"
                    : "text-pos-muted hover:text-pos-ink"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-11 items-center gap-1.5 rounded-[12px] border border-pos-border bg-pos-surface px-4 text-xs font-black text-pos-ink shadow-sm hover:border-pos-primary"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* 4 Clear High-Level Metric Tiles */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {/* Total Money */}
        <div className="rounded-[18px] border border-emerald-200 bg-gradient-to-br from-emerald-50 to-emerald-100/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Total Money Made
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
              <IndianRupee className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-3xl font-black text-emerald-950 tabular-nums">
            {formatInr(metrics.totalSales)}
          </p>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-bold">
            {metrics.growthPct >= 0 ? (
              <span className="inline-flex items-center text-emerald-700">
                <ArrowUpRight className="h-4 w-4" /> +{metrics.growthPct}%
              </span>
            ) : (
              <span className="inline-flex items-center text-rose-700">
                <ArrowDownRight className="h-4 w-4" /> {metrics.growthPct}%
              </span>
            )}
            <span className="text-emerald-700/80">vs previous {range}</span>
          </div>
        </div>

        {/* Bills & Orders */}
        <div className="rounded-[18px] border border-amber-200 bg-gradient-to-br from-amber-50 to-amber-100/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-amber-800">
              Bills &amp; Orders
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-white shadow-sm">
              <Receipt className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-3xl font-black text-amber-950 tabular-nums">
            {metrics.billCount}
          </p>
          <p className="mt-1.5 text-xs font-bold text-amber-800 tabular-nums">
            Cash {formatInr(metrics.cashSales)} · UPI {formatInr(metrics.upiSales)}
          </p>
        </div>

        {/* Glasses Sold */}
        <div className="rounded-[18px] border border-sky-200 bg-gradient-to-br from-sky-50 to-sky-100/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-sky-800">
              Glasses Sold
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm">
              <BarChart3 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-3xl font-black text-sky-950 tabular-nums">
            {metrics.totalJuicesSold}
          </p>
          <p className="mt-1.5 text-xs font-bold text-sky-800">
            Across {metrics.bestItems.length} juice items
          </p>
        </div>

        {/* Estimated Profit */}
        <div className="rounded-[18px] border border-purple-200 bg-gradient-to-br from-purple-50 to-purple-100/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-purple-800">
              Estimated Profit
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-600 text-white shadow-sm">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-3xl font-black text-purple-950 tabular-nums">
            {formatInr(metrics.grossProfit)}
          </p>
          <p className="mt-1.5 text-xs font-bold text-purple-800">
            After ingredient &amp; fruit cost
          </p>
        </div>
      </div>

      {/* Compact Detail Summary Strip */}
      <div className="flex flex-wrap gap-2 text-xs font-bold tabular-nums">
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
          Avg Bill: {formatInr(metrics.avgBill)}
        </span>
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
          Discounts: {formatInr(metrics.totalDiscounts)}
        </span>
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
          Cancelled: {metrics.cancelledCount}
        </span>
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
          Wastage: {formatInr(metrics.wastagePaise)}
        </span>
        <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
          Referrals Converted: {metrics.referralsConverted}
        </span>
        {(metrics.totalCgst > 0 || metrics.totalSgst > 0) && (
          <span className="rounded-lg border border-pos-border bg-pos-surface px-3 py-1.5">
            GST: CGST {formatInr(metrics.totalCgst)} + SGST {formatInr(metrics.totalSgst)}
          </span>
        )}
      </div>

      {/* Daily Sales Bar Chart for Week & Month */}
      {(range === "week" || range === "month") && metrics.recentDays.length > 0 && (
        <section className="rounded-[18px] border border-pos-border bg-pos-surface p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-black text-pos-ink">
                <Calendar className="h-5 w-5 text-pos-primary" />
                Daily Sales Trend
              </h2>
              <p className="text-xs text-pos-muted">How much money came in each day</p>
            </div>
          </div>
          <div className="flex h-36 items-end gap-2 pt-2">
            {metrics.recentDays.map(([day, val]) => {
              const h = Math.max(8, Math.round((val / maxDayVal) * 110));
              const dayLabel = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
                weekday: "short",
                day: "numeric",
              });
              return (
                <div key={day} className="flex flex-1 flex-col items-center gap-1.5" title={`${day}: ${formatInr(val)}`}>
                  <span className="text-[10px] font-black tabular-nums text-pos-ink">{formatInr(val)}</span>
                  <div
                    className="w-full rounded-t-[8px] bg-gradient-to-t from-emerald-600 to-teal-400 shadow-sm"
                    style={{ height: `${h}px` }}
                  />
                  <span className="text-[10px] font-bold text-pos-muted whitespace-nowrap">{dayLabel}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Juice Sales Leaderboard (Visual Horizontal Bar Charts) */}
      <section className="rounded-[18px] border border-pos-border bg-pos-surface p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-pos-ink">
              <Award className="h-5 w-5 text-amber-500" />
              Juice Sales Leaderboard (Which Juices Sell More)
            </h2>
            <p className="text-xs text-pos-muted">
              Ranked from best-selling to least-selling juice with total glasses and money made
            </p>
          </div>
        </div>

        {metrics.bestItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-pos-muted">No juice sales in this period.</p>
        ) : (
          <div className="space-y-3">
            {metrics.bestItems.map(([name, s], idx) => {
              const pct = Math.max(6, Math.min(100, Math.round((s.qty / maxItemQty) * 100)));
              const isTop3 = idx < 3;
              return (
                <div
                  key={name}
                  className="flex flex-col gap-2 rounded-[14px] border border-pos-border bg-pos-bg p-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  {/* Juice Icon & Rank */}
                  <div className="flex items-center gap-3 sm:w-56 shrink-0">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        idx === 0
                          ? "bg-amber-400 text-white shadow-sm"
                          : idx === 1
                            ? "bg-gray-300 text-gray-800"
                            : idx === 2
                              ? "bg-amber-700 text-white"
                              : "bg-pos-surface text-pos-muted border border-pos-border"
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <JuiceVisual name={name} className="h-10 w-10 shrink-0 rounded-[8px]" iconSize="h-7 w-7" />
                    <span className="truncate text-sm font-black text-pos-ink">{name}</span>
                  </div>

                  {/* Horizontal Bar Chart */}
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs font-black mb-1">
                      <span className="text-pos-ink tabular-nums">{s.qty} glasses sold</span>
                      <span className="text-pos-primary tabular-nums">{formatInr(s.rev)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-white border border-pos-border">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isTop3
                            ? "bg-gradient-to-r from-amber-400 to-pos-primary"
                            : "bg-pos-primary/80"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Busiest Time of Day (Hour-by-Hour Visual Wave) */}
      <section className="rounded-[18px] border border-pos-border bg-pos-surface p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-pos-ink">
              <Clock className="h-5 w-5 text-pos-primary" />
              Busiest Hours of the Day
            </h2>
            <p className="text-xs text-pos-muted">See when your shop gets the most customers</p>
          </div>
        </div>

        <div className="mt-4 flex h-32 items-end gap-1 pt-2">
          {metrics.hours.map((count, hr) => {
            const h = Math.max(4, Math.round((count / maxHour) * 88));
            const isPeak = count === maxHour && count > 0;
            return (
              <div
                key={hr}
                className="flex flex-1 flex-col items-center gap-1"
                title={`${formatHour(hr)}: ${count} bills`}
              >
                {isPeak && (
                  <span className="rounded bg-rose-500 px-1 text-[8px] font-black text-white">Peak</span>
                )}
                <div
                  className={`w-full rounded-t-[6px] transition-all ${
                    isPeak
                      ? "bg-rose-500 shadow-sm"
                      : count > 0
                        ? "bg-pos-primary"
                        : "bg-gray-200"
                  }`}
                  style={{ height: `${h}px` }}
                />
                {hr % 3 === 0 && (
                  <span className="text-[10px] font-bold text-pos-muted tabular-nums">
                    {formatHour(hr)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
