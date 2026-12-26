"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  CreditCard,
  Gift,
  Heart,
  KeyRound,
  Merge,
  Phone,
  Printer,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Star,
  UserPlus,
  Users,
} from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { formatInr } from "@/lib/domain/money";
import { getPosLocalDb } from "@/lib/offline/db";
import {
  createCustomerLocal,
  issueReplacementCardLocal,
  mergeCustomersLocal,
} from "@/lib/offline/repository";
import type {
  BillLineRecord,
  BillRecord,
  CustomerCardRecord,
  CustomerRecord,
  RewardRecord,
  ShopSettingsRecord,
} from "@/lib/types/domain";

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const AVATAR_COLORS = [
  "bg-amber-100 text-amber-800 border-amber-200",
  "bg-emerald-100 text-emerald-800 border-emerald-200",
  "bg-rose-100 text-rose-800 border-rose-200",
  "bg-sky-100 text-sky-800 border-sky-200",
  "bg-purple-100 text-purple-800 border-purple-200",
];

function avatarColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

export default function AdminCustomersPage() {
  const { ready, authRequired, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [settings, setSettings] = useState<ShopSettingsRecord | null>(null);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [cards, setCards] = useState<CustomerCardRecord[]>([]);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [billLines, setBillLines] = useState<BillLineRecord[]>([]);
  const [rewards, setRewards] = useState<RewardRecord[]>([]);

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [setupCodeResult, setSetupCodeResult] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, c, cd, b, bl, r] = await Promise.all([
      db.shop_settings.get(1),
      db.customers.toArray(),
      db.customer_cards.toArray(),
      db.bills.toArray(),
      db.bill_lines.toArray(),
      db.rewards.toArray(),
    ]);
    setSettings(s ?? null);
    setCustomers(c.filter((x) => x.status === "active").sort((x, y) => y.total_visits - x.total_visits));
    setCards(cd);
    setBills(b);
    setBillLines(bl);
    setRewards(r);
    setLoadedAtMs(Date.now());
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q));
  }, [customers, search]);

  const selected = customers.find((c) => c.id === selectedId) ?? null;
  const activeCard = selected
    ? cards.find((cd) => cd.customer_id === selected.id && cd.status === "active") ?? null
    : null;
  const custBills = useMemo(
    () =>
      selected
        ? bills
            .filter((b) => b.customer_id === selected.id && b.status === "paid")
            .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime())
        : [],
    [selected, bills]
  );
  const custRewards = selected
    ? rewards.filter(
        (r) =>
          r.customer_id === selected.id &&
          r.status === "ready" &&
          (loadedAtMs === 0 || new Date(r.expires_at).getTime() >= loadedAtMs)
      )
    : [];

  const favouriteJuice = useMemo(() => {
    if (!selected) return "Not yet";
    const billIds = new Set(custBills.map((b) => b.id));
    const counts = new Map<string, number>();
    for (const l of billLines) {
      if (!billIds.has(l.bill_id)) continue;
      counts.set(l.item_name_snapshot, (counts.get(l.item_name_snapshot) ?? 0) + l.quantity);
    }
    let best = "Not yet";
    let max = 0;
    for (const [k, v] of counts.entries()) {
      if (v > max) {
        max = v;
        best = k;
      }
    }
    return best;
  }, [selected, custBills, billLines]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    try {
      const { customer } = await createCustomerLocal({
        name: addName,
        phone: addPhone.trim(),
        channel: "keypad",
        consentOffers: false,
        issueCard: false,
      });
      setAddName("");
      setAddPhone("");
      setSelectedId(customer.id);
      setNotice(`Added ${customer.name} (${customer.phone}).`);
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add customer.");
    }
  }

  async function handleIssueSetupCode(customerId: string) {
    setErrorMsg(null);
    setSetupCodeResult(null);
    try {
      const res = await fetch("/api/pos/customers/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, action: "setup_code" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not issue setup code.");
        return;
      }
      setSetupCodeResult(json.setupCode);
      setNotice(`One-time setup code ready: ${json.setupCode} (valid 24 hours).`);
    } catch {
      setErrorMsg("Connect to the internet and sign in to issue a setup code.");
    }
  }

  async function handleMerge() {
    if (!selected || !mergeTargetId) return;
    if (!window.confirm(`Merge duplicate into ${selected.name}? Stickers & bills will combine.`)) return;
    setErrorMsg(null);
    try {
      await mergeCustomersLocal(selected.id, mergeTargetId);
      setMergeTargetId("");
      setNotice("Customers merged cleanly!");
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Merge failed.");
    }
  }

  const boardSize = settings?.sticker_board_size ?? 10;

  return (
    <main className="p-4 sm:p-5 space-y-4">
      <div className="no-print flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">Customers ({customers.length})</h1>
          <p className="text-xs text-pos-muted">
            See your regular customers, their stamps, and their favourite juices.
          </p>
        </div>
      </div>

      {notice && (
        <p className="no-print rounded-[10px] border border-pos-primary/30 bg-pos-primary/10 px-3 py-2.5 text-xs font-bold text-pos-primary">
          {notice}
        </p>
      )}
      {errorMsg && (
        <p className="no-print rounded-[10px] border border-pos-danger/30 bg-pos-danger-bg px-3 py-2.5 text-xs font-bold text-pos-danger">
          {errorMsg}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        {/* Left List */}
        <div className="no-print space-y-3">
          <form
            onSubmit={handleAdd}
            className="space-y-2.5 rounded-[14px] border border-pos-border bg-pos-surface p-3.5 shadow-sm"
          >
            <p className="flex items-center gap-1.5 text-sm font-bold text-pos-ink">
              <UserPlus className="h-4 w-4 text-pos-primary" />
              Add New Customer
            </p>
            <input
              required
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              placeholder="Customer Name"
              className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-medium"
            />
            <input
              required
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              maxLength={10}
              value={addPhone}
              onChange={(e) => setAddPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="10-digit Mobile Number"
              className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-medium tabular-nums"
            />
            <button
              type="submit"
              className="h-11 w-full rounded-[10px] bg-pos-primary text-xs font-extrabold text-white"
            >
              Add Customer
            </button>
          </form>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-pos-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or phone..."
              className="h-11 w-full rounded-[12px] border border-pos-border bg-pos-surface pr-3 pl-10 text-xs font-medium"
            />
          </div>

          <ul className="max-h-[460px] space-y-2 overflow-y-auto pr-0.5">
            {authRequired && (
              <li className="rounded-[12px] border border-pos-warning/40 bg-pos-warning-bg p-3 text-center text-xs">
                <p className="font-bold text-pos-warning">
                  Sign in once to show registered customers
                </p>
                <Link
                  href="/admin/login"
                  className="mt-2 inline-flex h-9 items-center rounded-[8px] bg-pos-ink px-3 text-[11px] font-bold text-white"
                >
                  Sign In →
                </Link>
              </li>
            )}
            {filtered.map((c) => {
              const pct = Math.min(100, Math.round((c.current_stickers / boardSize) * 100));
              const isSelected = selectedId === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={[
                      "flex w-full items-center gap-3 rounded-[12px] border p-3 text-left transition",
                      isSelected
                        ? "border-pos-primary bg-pos-primary/10 ring-1 ring-pos-primary"
                        : "border-pos-border bg-pos-surface hover:border-pos-primary",
                    ].join(" ")}
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-extrabold ${avatarColor(c.id)}`}
                    >
                      {getInitials(c.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-pos-ink">{c.name}</p>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-extrabold text-amber-600 tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {c.current_stickers}/{boardSize}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-pos-muted tabular-nums">
                        {c.phone ?? "QR Card"} · {c.total_visits} visits · {formatInr(c.total_spent_paise)}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-pos-bg">
                        <div
                          className="h-full rounded-full bg-pos-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="rounded-[12px] border border-dashed border-pos-border p-6 text-center text-xs text-pos-muted">
                No customers found
              </li>
            )}
          </ul>
        </div>

        {/* Right Visual Profile */}
        <section className="rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-sm">
          {!selected ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-pos-bg text-pos-muted">
                <Users className="h-8 w-8" />
              </div>
              <p className="mt-3 text-sm font-bold text-pos-ink">Select a Customer</p>
              <p className="mt-1 text-xs text-pos-muted">
                Tap any customer on the left to see their stamps, visits, and QR card.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Customer Header */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-pos-border pb-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`flex h-14 w-14 items-center justify-center rounded-full border text-lg font-extrabold ${avatarColor(selected.id)}`}
                  >
                    {getInitials(selected.name)}
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-pos-ink">{selected.name}</h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-pos-muted tabular-nums">
                      <Phone className="h-3.5 w-3.5" />
                      {selected.phone ?? "No phone number"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {custRewards.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-extrabold text-amber-800">
                      <Gift className="h-4 w-4" />
                      {custRewards.length} Free Reward Ready!
                    </span>
                  )}
                  <Link
                    href={`/admin?customer=${encodeURIComponent(selected.id)}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-primary px-4 text-xs font-extrabold text-white"
                  >
                    <ReceiptIndianRupee className="h-4 w-4" />
                    Bill Now
                  </Link>
                </div>
              </div>

              {/* Big Visual Stat Cards */}
              <div className="no-print grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[12px] bg-emerald-50 p-3.5 text-center border border-emerald-200">
                  <p className="text-[11px] font-bold text-emerald-700">Total Visits</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-900 tabular-nums">
                    {selected.total_visits}
                  </p>
                </div>
                <div className="rounded-[12px] bg-amber-50 p-3.5 text-center border border-amber-200">
                  <p className="text-[11px] font-bold text-amber-700">Total Spent</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-900 tabular-nums">
                    {formatInr(selected.total_spent_paise)}
                  </p>
                </div>
                <div className="rounded-[12px] bg-sky-50 p-3.5 text-center border border-sky-200">
                  <p className="text-[11px] font-bold text-sky-700">Stamps</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-900 tabular-nums">
                    {selected.current_stickers}/{boardSize}
                  </p>
                </div>
                <div className="rounded-[12px] bg-rose-50 p-3.5 text-center border border-rose-200">
                  <p className="flex items-center justify-center gap-1 text-[11px] font-bold text-rose-700">
                    <Heart className="h-3 w-3 fill-rose-500" /> Favourite
                  </p>
                  <p className="mt-1.5 truncate text-sm font-extrabold text-rose-900">
                    {favouriteJuice}
                  </p>
                </div>
              </div>

              {/* Visual Stamp Board */}
              <div className="no-print rounded-[12px] border border-pos-border bg-pos-bg p-4">
                <p className="mb-2.5 text-xs font-bold text-pos-ink">
                  Free Juice Stamp Card ({selected.current_stickers} of {boardSize} stamps)
                </p>
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: boardSize }).map((_, idx) => {
                    const filled = idx < selected.current_stickers;
                    return (
                      <div
                        key={idx}
                        className={[
                          "flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs font-extrabold transition",
                          filled
                            ? "border-amber-500 bg-amber-400 text-white shadow-sm"
                            : "border-dashed border-gray-300 bg-white text-gray-400",
                        ].join(" ")}
                      >
                        {filled ? <Star className="h-5 w-5 fill-white" /> : idx + 1}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Printable Customer QR Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border-2 border-dashed border-pos-primary/40 bg-emerald-50/30 p-4 print:border-solid print:bg-white">
                <div className="flex items-center gap-4">
                  {activeCard ? (
                    <div className="rounded-[10px] border border-pos-border bg-white p-2.5 shadow-sm">
                      <QRCodeSVG value={activeCard.qr_token} size={96} />
                    </div>
                  ) : (
                    <div className="flex h-24 w-24 items-center justify-center rounded-[10px] border border-pos-border bg-white text-pos-muted">
                      <CreditCard className="h-8 w-8" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-extrabold text-pos-ink">
                      {settings?.shop_name ?? "FreshSip"} Loyalty Card
                    </p>
                    <p className="text-xs font-bold text-pos-primary">{selected.name}</p>
                    <p className="mt-1 text-[11px] text-pos-muted">
                      {activeCard ? "Scan this QR at billing to add stamps" : "No QR card issued yet"}
                    </p>
                  </div>
                </div>
                <div className="no-print flex gap-2">
                  {activeCard && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-ink px-3.5 text-xs font-bold text-white"
                    >
                      <Printer className="h-4 w-4" /> Print Card
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await issueReplacementCardLocal(selected.id, "Issued from customer profile");
                      setNotice(`New QR card ready for ${selected.name}.`);
                      await refreshSyncStatus();
                      void triggerSync();
                      bumpRevision();
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-pos-border bg-white px-3.5 text-xs font-bold text-pos-ink"
                  >
                    <RefreshCw className="h-4 w-4" /> {activeCard ? "New QR Card" : "Create QR Card"}
                  </button>
                </div>
              </div>

              {/* Account Tools (Setup Code for web login & Duplicate Merge) */}
              <details className="no-print rounded-[12px] border border-pos-border bg-pos-bg p-3 text-xs">
                <summary className="cursor-pointer font-bold text-pos-ink">
                  Account tools (Web setup code &amp; Merge duplicates)
                </summary>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {!selected.has_web_login && selected.phone && (
                    <button
                      type="button"
                      onClick={() => void handleIssueSetupCode(selected.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-pos-ink px-3 text-xs font-bold text-white"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Issue Web Setup Code
                    </button>
                  )}
                  {setupCodeResult && (
                    <span className="rounded bg-amber-100 px-2.5 py-1 font-mono text-xs font-black tracking-widest text-amber-900">
                      {setupCodeResult}
                    </span>
                  )}
                  <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[240px]">
                    <select
                      value={mergeTargetId}
                      onChange={(e) => setMergeTargetId(e.target.value)}
                      className="h-9 flex-1 rounded-[8px] border border-pos-border bg-white px-2 text-xs"
                    >
                      <option value="">Merge duplicate into {selected.name}...</option>
                      {customers
                        .filter((c) => c.id !== selected.id)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.phone ?? "Card"})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!mergeTargetId}
                      onClick={() => void handleMerge()}
                      className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-pos-danger/40 bg-pos-danger-bg px-3 font-bold text-pos-danger disabled:opacity-50"
                    >
                      <Merge className="h-3.5 w-3.5" />
                      Merge
                    </button>
                  </div>
                </div>
              </details>

              {/* Recent Bills */}
              <div className="no-print">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-pos-ink">
                  <ReceiptIndianRupee className="h-4 w-4 text-pos-primary" />
                  Recent Bills ({custBills.length})
                </h3>
                {custBills.length === 0 ? (
                  <p className="rounded-[10px] bg-pos-bg p-3 text-xs text-pos-muted">No bills yet.</p>
                ) : (
                  <ul className="divide-y divide-pos-border rounded-[10px] border border-pos-border">
                    {custBills.slice(0, 6).map((b) => (
                      <li key={b.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                        <div>
                          <span className="font-bold text-pos-ink">{b.bill_number}</span>
                          <span className="ml-2 text-pos-muted tabular-nums">{b.business_date}</span>
                        </div>
                        <span className="font-extrabold text-pos-primary tabular-nums">
                          {formatInr(b.total_paise, { showZeroDecimals: true })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
