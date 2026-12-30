"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CreditCard,
  Download,
  Edit3,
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
  TicketPercent,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { ColorfulQr } from "@/components/shared/ColorfulQr";
import { formatInr } from "@/lib/domain/money";
import { getPosLocalDb } from "@/lib/offline/db";
import { downloadLoyaltyCardPng } from "@/lib/qr/download-qr-png";
import {
  createCustomerLocal,
  enqueueEntitySync,
  issueReplacementCardLocal,
  mergeCustomersLocal,
} from "@/lib/offline/repository";
import type {
  BillLineRecord,
  BillRecord,
  CouponRecord,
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
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);

  const [search, setSearch] = useState("");
  const [filterChip, setFilterChip] = useState<"all" | "reward" | "card">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [setupCodeResult, setSetupCodeResult] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [resetPinInput, setResetPinInput] = useState("");
  const [editingCust, setEditingCust] = useState<CustomerRecord | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, c, cd, b, bl, r, cp] = await Promise.all([
      db.shop_settings.get(1),
      db.customers.toArray(),
      db.customer_cards.toArray(),
      db.bills.toArray(),
      db.bill_lines.toArray(),
      db.rewards.toArray(),
      db.coupons.toArray(),
    ]);
    setSettings(s ?? null);
    setCustomers(c.filter((x) => x.status === "active").sort((x, y) => y.total_visits - x.total_visits));
    setCards(cd);
    setBills(b);
    setBillLines(bl);
    setRewards(r);
    setCoupons(cp);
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
    return customers.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !(c.phone ?? "").includes(q)) return false;
      if (filterChip === "reward") {
        return rewards.some(
          (r) =>
            r.customer_id === c.id &&
            r.status === "ready" &&
            (loadedAtMs === 0 || new Date(r.expires_at).getTime() >= loadedAtMs)
        );
      }
      if (filterChip === "card") {
        return cards.some((cd) => cd.customer_id === c.id && cd.status === "active");
      }
      return true;
    });
  }, [customers, search, filterChip, rewards, cards, loadedAtMs]);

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
  const custClaimedCoupons = selected
    ? coupons.filter(
        (c) =>
          c.claimed_by_customer_id === selected.id &&
          c.status === "unused" &&
          (loadedAtMs === 0 || new Date(c.expires_at).getTime() >= loadedAtMs)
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

  async function handleSaveEditCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCust || !editingCust.name.trim()) return;
    setErrorMsg(null);
    const updated: CustomerRecord = {
      ...editingCust,
      name: editingCust.name.trim(),
      phone: editingCust.phone?.trim() || null,
      birthday: editingCust.birthday || null,
      consent_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().customers.put(updated);
    await enqueueEntitySync("customer", "upsert", updated as unknown as Record<string, unknown>);
    setEditingCust(null);
    setNotice(`Updated ${updated.name}.`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleResetPin(customerId: string) {
    if (!/^\d{4}$/.test(resetPinInput)) {
      setErrorMsg("Enter a 4-digit PIN.");
      return;
    }
    setErrorMsg(null);
    try {
      const res = await fetch("/api/pos/customers/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, newPin: resetPinInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not reset PIN.");
        return;
      }
      setResetPinInput("");
      setNotice("Customer web PIN updated!");
    } catch {
      setErrorMsg("Connect & sign in online to reset a web PIN.");
    }
  }

  async function handleArchiveCustomer(cust: CustomerRecord) {
    if (!window.confirm(`Archive "${cust.name}"? Past bills remain intact for records.`)) return;
    const updated: CustomerRecord = {
      ...cust,
      status: "deleted",
      phone: null,
      consent_offers: false,
      has_web_login: false,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().customers.put(updated);
    await enqueueEntitySync("customer", "upsert", updated as unknown as Record<string, unknown>);
    setSelectedId(null);
    setNotice(`Archived "${cust.name}".`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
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

          <div className="flex gap-1.5">
            {[
              { id: "all", label: "All" },
              { id: "reward", label: "Reward Ready" },
              { id: "card", label: "QR Card" },
            ].map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setFilterChip(ch.id as "all" | "reward" | "card")}
                className={`h-8 rounded-full px-3 text-[11px] font-bold ${
                  filterChip === ch.id
                    ? "bg-pos-primary text-white"
                    : "border border-pos-border bg-pos-surface text-pos-muted"
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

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
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-pos-muted tabular-nums">
                      <Phone className="h-3.5 w-3.5" />
                      {selected.phone ?? "No phone number"}
                      {selected.consent_offers ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          WA Opt-in
                        </span>
                      ) : (
                        <span className="rounded-full bg-pos-bg px-2 py-0.5 text-[10px] font-bold text-pos-muted">
                          No WA promo
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingCust(selected)}
                    className="inline-flex h-10 items-center gap-1 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-bold text-pos-ink"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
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

              {/* Claimed VIP Gift Stickers */}
              {custClaimedCoupons.length > 0 && (
                <div className="no-print flex flex-wrap gap-2">
                  {custClaimedCoupons.map((cpn) => (
                    <span
                      key={cpn.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900"
                    >
                      <TicketPercent className="h-3.5 w-3.5 text-amber-600" />
                      {cpn.label} (
                      {cpn.discount_type === "percent"
                        ? `${cpn.discount_value / 100}% off`
                        : `${formatInr(cpn.discount_value)} off`}
                      )
                    </span>
                  ))}
                </div>
              )}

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
                    <ColorfulQr
                      svgId={`loyalty-card-qr-${activeCard.id}`}
                      value={activeCard.qr_token}
                      theme="card"
                      size={92}
                      logoSrc={settings?.logo_url}
                    />
                  ) : (
                    <div className="flex h-24 w-24 items-center justify-center rounded-[10px] border border-pos-border bg-white text-pos-muted">
                      <CreditCard className="h-8 w-8" />
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-1.5">
                      <BrandLogo
                        src={settings?.logo_url}
                        alt={settings?.shop_name ?? "Fresh Juice Point"}
                        size={26}
                      />
                      <p className="text-sm font-extrabold text-pos-ink">
                        {settings?.shop_name ?? "Fresh Juice Point"} Loyalty Card
                      </p>
                    </div>
                    <p className="text-xs font-bold text-pos-primary">{selected.name}</p>
                    <p className="mt-1 text-[11px] text-pos-muted">
                      {activeCard ? "Scan this QR at billing to add stamps" : "No QR card issued yet"}
                    </p>
                  </div>
                </div>
                <div className="no-print flex flex-wrap gap-2">
                  {activeCard && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadLoyaltyCardPng({
                            svgId: `loyalty-card-qr-${activeCard.id}`,
                            filename: `loyalty-card-${selected.name}.png`,
                            shopName: settings?.shop_name ?? "Fresh Juice Point",
                            customerName: selected.name,
                            logoUrl: settings?.logo_url,
                          })
                        }
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-primary px-3.5 text-xs font-bold text-white"
                      >
                        <Download className="h-4 w-4" /> Save Card
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-ink px-3.5 text-xs font-bold text-white"
                      >
                        <Printer className="h-4 w-4" /> Print Card
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        activeCard &&
                        !window.confirm(`Block old card and issue a new QR card for ${selected.name}?`)
                      ) {
                        return;
                      }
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

              {/* Account Tools (Setup Code, PIN Reset, Merge, Archive) */}
              <details className="no-print rounded-[12px] border border-pos-border bg-pos-bg p-3 text-xs">
                <summary className="cursor-pointer font-bold text-pos-ink">
                  Account tools (Setup code, Reset PIN, Merge &amp; Archive)
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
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
                    {selected.phone && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={resetPinInput}
                          onChange={(e) => setResetPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                          placeholder="New 4-digit PIN"
                          className="h-9 w-32 rounded-[8px] border border-pos-border bg-white px-2.5 text-xs tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => void handleResetPin(selected.id)}
                          className="h-9 rounded-[8px] border border-pos-border bg-white px-3 font-bold text-pos-ink"
                        >
                          Reset PIN
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pos-border pt-2.5">
                    <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[220px]">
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
                    <button
                      type="button"
                      onClick={() => void handleArchiveCustomer(selected)}
                      className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-pos-danger/40 bg-white px-3 font-bold text-pos-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Archive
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

      {/* Edit Customer Modal */}
      {editingCust && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEditCustomer}
            className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-bold">Edit Customer</h2>
              <button
                type="button"
                onClick={() => setEditingCust(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded border border-pos-border"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block text-xs font-bold">
              Name
              <input
                required
                value={editingCust.name}
                onChange={(e) => setEditingCust({ ...editingCust, name: e.target.value })}
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs"
              />
            </label>
            <label className="block text-xs font-bold">
              Mobile Number
              <input
                inputMode="numeric"
                maxLength={10}
                value={editingCust.phone ?? ""}
                onChange={(e) =>
                  setEditingCust({
                    ...editingCust,
                    phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                  })
                }
                placeholder="10-digit mobile"
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs tabular-nums"
              />
            </label>
            <label className="block text-xs font-bold">
              Birthday (optional)
              <input
                type="date"
                value={editingCust.birthday ?? ""}
                onChange={(e) => setEditingCust({ ...editingCust, birthday: e.target.value })}
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs"
              />
            </label>
            <label className="flex items-center gap-2 rounded-[8px] bg-pos-bg p-2.5 text-xs font-bold">
              <input
                type="checkbox"
                checked={editingCust.consent_offers}
                onChange={(e) => setEditingCust({ ...editingCust, consent_offers: e.target.checked })}
                className="h-4 w-4"
              />
              Agreed to receive WhatsApp offers
            </label>
            <button
              type="submit"
              className="h-11 w-full rounded-[10px] bg-pos-primary text-xs font-extrabold text-white"
            >
              Save Customer
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
