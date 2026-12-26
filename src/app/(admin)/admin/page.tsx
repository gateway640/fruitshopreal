"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Gift,
  History,
  Minus,
  PauseCircle,
  Plus,
  QrCode,
  ReceiptIndianRupee,
  Search,
  Star,
  TicketPercent,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { InvoiceSlipModal } from "@/components/admin/InvoiceSlip";
import { usePos } from "@/components/admin/PosProvider";
import { QrScannerModal } from "@/components/admin/QrScannerModal";
import { JuiceVisual } from "@/components/shared/JuiceVisual";
import { calculateBillTax } from "@/lib/domain/gst";
import { formatInr } from "@/lib/domain/money";
import { getIndianFinancialYear, getIstDateString, getNextBillAndToken } from "@/lib/domain/numbering";
import { evaluateOffers, type EvaluatedDiscount } from "@/lib/domain/offers";
import { buildWhatsAppBillText, buildWhatsAppUrl } from "@/lib/domain/whatsapp";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import {
  createCustomerLocal,
  enqueueOutboxEvent,
  savePaidBillAtomic,
  type AppliedDiscountChoice,
} from "@/lib/offline/repository";
import type {
  BillLineRecord,
  BillRecord,
  CartLine,
  CheckInRecord,
  CouponRecord,
  CustomerRecord,
  DraftCartRecord,
  ItemSizeRecord,
  MenuItemRecord,
  OfferRuleRecord,
  RewardRecord,
  ShopSettingsRecord,
} from "@/lib/types/domain";

const ACTIVE_DRAFT_ID = "active-cart";

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const AVATAR_COLORS = [
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-800",
  "bg-rose-100 text-rose-800",
  "bg-sky-100 text-sky-800",
  "bg-purple-100 text-purple-800",
];

function avatarColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

export default function AdminBillingPage() {
  const { ready, authRequired, triggerSync, dataRevision, bumpRevision, refreshSyncStatus } = usePos();

  const [settings, setSettings] = useState<ShopSettingsRecord | null>(null);
  const [nextBillPreview, setNextBillPreview] = useState("FJ2627-00001");
  const [items, setItems] = useState<MenuItemRecord[]>([]);
  const [sizes, setSizes] = useState<ItemSizeRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);
  const [rewards, setRewards] = useState<RewardRecord[]>([]);
  const [offerRules, setOfferRules] = useState<OfferRuleRecord[]>([]);
  const [heldBills, setHeldBills] = useState<DraftCartRecord[]>([]);

  const [menuSearch, setMenuSearch] = useState("");
  const [custSearch, setCustSearch] = useState("");

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCheckInId, setSelectedCheckInId] = useState<string | null>(null);
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [discountOverrideKey, setDiscountOverrideKey] = useState<string>("auto");
  const [couponError, setCouponError] = useState<string | null>(null);

  // Modals
  const [scannerMode, setScannerMode] = useState<"card" | "coupon" | null>(null);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [showHeldDrawer, setShowHeldDrawer] = useState(false);
  const [paying, setPaying] = useState(false);
  const [todaySummary, setTodaySummary] = useState({ totalPaise: 0, billCount: 0 });
  const [lastResult, setLastResult] = useState<{
    bill: BillRecord;
    lines: BillLineRecord[];
    stickerCount: number | null;
    waUrl: string | null;
  } | null>(null);

  const loadData = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, mItems, mSizes, custs, checks, rews, rules, drafts] = await Promise.all([
      db.shop_settings.get(1),
      db.menu_items.toArray(),
      db.item_sizes.toArray(),
      db.customers.toArray(),
      db.check_ins.toArray(),
      db.rewards.toArray(),
      db.offer_rules.toArray(),
      db.draft_carts.toArray(),
    ]);

    const bDate = getIstDateString();
    const todayBills = await db.bills.where("business_date").equals(bDate).toArray();
    const paidToday = todayBills.filter((b) => b.status === "paid");
    setTodaySummary({
      totalPaise: paidToday.reduce((sum, b) => sum + b.total_paise, 0),
      billCount: paidToday.length,
    });

    if (s) {
      setSettings(s);
      const fy = getIndianFinancialYear(bDate);
      const counter = await db.fy_bill_counters.get(fy);
      const next = getNextBillAndToken({
        prefix: s.invoice_prefix,
        lastBillSeq: counter?.last_bill_seq ?? 0,
        lastTokenDate: counter?.last_token_date ?? null,
        lastTokenNumber: counter?.last_token_number ?? 0,
      });
      setNextBillPreview(next.billNumber);
    }

    setItems(mItems.filter((i) => i.is_active).sort((a, b) => a.sort_order - b.sort_order));
    setSizes(mSizes.filter((sz) => sz.is_active).sort((a, b) => a.sort_order - b.sort_order));
    setCustomers(
      custs
        .filter((c) => c.status === "active")
        .sort((a, b) => {
          const aTime = a.last_visit_at ? new Date(a.last_visit_at).getTime() : new Date(a.created_at).getTime();
          const bTime = b.last_visit_at ? new Date(b.last_visit_at).getTime() : new Date(b.created_at).getTime();
          return bTime - aTime;
        })
    );
    setCheckIns(
      checks
        .filter((ci) => ci.status === "waiting" && new Date(ci.expires_at).getTime() > Date.now())
        .sort((a, b) => new Date(b.checked_in_at).getTime() - new Date(a.checked_in_at).getTime())
    );
    setRewards(rews);
    setOfferRules(rules);
    setLoadedAtMs(Date.now());

    const active = drafts.find((d) => d.id === ACTIVE_DRAFT_ID);
    if (active) {
      try {
        const parsedLines = JSON.parse(active.items_json) as CartLine[];
        if (parsedLines.length > 0) {
          setCartLines((prev) => (prev.length === 0 ? parsedLines : prev));
          setSelectedCustomerId((prev) => prev ?? active.customer_id);
          setSelectedCheckInId((prev) => prev ?? active.check_in_id);
        }
      } catch {
        // ignore corrupt draft
      }
    }
    setHeldBills(drafts.filter((d) => d.id !== ACTIVE_DRAFT_ID));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, loadData]);

  // Persist active cart crash-safely on every edit
  useEffect(() => {
    if (!ready) return;
    const db = getPosLocalDb();
    if (cartLines.length === 0) {
      db.draft_carts.delete(ACTIVE_DRAFT_ID).catch(() => {});
      return;
    }
    const cust = customers.find((c) => c.id === selectedCustomerId);
    db.draft_carts
      .put({
        id: ACTIVE_DRAFT_ID,
        label: cust?.name ?? "Walk-in",
        customer_id: selectedCustomerId,
        customer_name: cust?.name ?? null,
        check_in_id: selectedCheckInId,
        items_json: JSON.stringify(cartLines),
        coupon_id: appliedCoupon?.id ?? null,
        selected_discount_override_json: discountOverrideKey,
        updated_at: new Date().toISOString(),
      })
      .catch(() => {});
  }, [ready, cartLines, selectedCustomerId, selectedCheckInId, appliedCoupon, discountOverrideKey, customers]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const customerRewards = useMemo(
    () => rewards.filter((r) => r.customer_id === selectedCustomerId && r.status === "ready"),
    [rewards, selectedCustomerId]
  );

  const filteredItems = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, menuSearch]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q)
    );
  }, [customers, custSearch]);

  const cartQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of cartLines) {
      map.set(l.menuItemId, (map.get(l.menuItemId) ?? 0) + l.quantity);
    }
    return map;
  }, [cartLines]);

  const subtotalPaise = useMemo(
    () =>
      cartLines.reduce(
        (sum, l) => sum + (l.unitBasePricePaise + l.addons.reduce((s, a) => s + a.pricePaise, 0)) * l.quantity,
        0
      ),
    [cartLines]
  );

  const offerEval = useMemo(() => {
    return evaluateOffers({
      subtotalPaise,
      customerBirthday: selectedCustomer?.birthday,
      items: cartLines.map((l) => ({
        menuItemId: l.menuItemId,
        unitBasePricePaise: l.unitBasePricePaise,
        unitTotalPricePaise: l.unitBasePricePaise + l.addons.reduce((s, a) => s + a.pricePaise, 0),
        quantity: l.quantity,
      })),
      rewards: customerRewards.map((r) => ({
        id: r.id,
        title: r.title,
        discountType: r.discount_type,
        discountValue: r.discount_value,
        minBillPaise: r.min_bill_paise,
        maxDiscountPaise: r.max_discount_paise,
        eligibleMenuItemIds: r.eligible_menu_item_ids,
        status: r.status,
        expiresAt: r.expires_at,
      })),
      offerRules: offerRules.map((o) => ({
        id: o.id,
        name: o.name,
        offerType: o.offer_type,
        discountType: o.discount_type,
        discountValue: o.discount_value,
        minBillPaise: o.min_bill_paise,
        maxDiscountPaise: o.max_discount_paise,
        eligibleMenuItemIds: o.eligible_menu_item_ids,
        birthdayDaysBefore: o.birthday_days_before,
        birthdayDaysAfter: o.birthday_days_after,
        isActive: o.is_active,
        startsAt: o.starts_at,
        endsAt: o.ends_at,
      })),
      appliedCoupon: appliedCoupon
        ? {
            id: appliedCoupon.id,
            label: appliedCoupon.label,
            discountType: appliedCoupon.discount_type,
            discountValue: appliedCoupon.discount_value,
            minBillPaise: appliedCoupon.min_bill_paise,
            maxDiscountPaise: appliedCoupon.max_discount_paise,
            status: appliedCoupon.status,
            expiresAt: appliedCoupon.expires_at,
          }
        : null,
    });
  }, [subtotalPaise, selectedCustomer, cartLines, customerRewards, offerRules, appliedCoupon]);

  const activeDiscount: EvaluatedDiscount | null = useMemo(() => {
    if (discountOverrideKey === "none") return null;
    if (discountOverrideKey === "auto") return offerEval.best;
    return offerEval.candidates.find((c) => `${c.sourceType}:${c.sourceId}` === discountOverrideKey) ?? offerEval.best;
  }, [discountOverrideKey, offerEval]);

  const taxSummary = useMemo(() => {
    return calculateBillTax({
      lines: cartLines.map((l) => ({
        id: l.uid,
        lineSubtotalPaise:
          (l.unitBasePricePaise + l.addons.reduce((s, a) => s + a.pricePaise, 0)) * l.quantity,
        taxRateBps: l.taxRateBps,
      })),
      billDiscountPaise: activeDiscount?.discountPaise ?? 0,
      gstMode: settings?.gst_mode ?? "composition",
      priceTaxMode: settings?.price_tax_mode ?? "inclusive",
    });
  }, [cartLines, activeDiscount, settings]);

  function addJuiceDirectly(item: MenuItemRecord) {
    if (item.is_sold_out) return;
    const itemSizes = sizes.filter((s) => s.menu_item_id === item.id);
    const defaultSize = itemSizes.find((s) => s.is_default) ?? itemSizes[0] ?? null;
    const uid = `${item.id}|${defaultSize?.id ?? "base"}|`;
    setCartLines((prev) => {
      const idx = prev.findIndex((l) => l.uid === uid);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          uid,
          menuItemId: item.id,
          menuItemName: item.name,
          sizeId: defaultSize?.id ?? null,
          sizeName: defaultSize?.name ?? null,
          hsnSacCode: item.hsn_sac_code,
          taxRateBps: item.tax_rate_bps,
          unitBasePricePaise: defaultSize?.price_paise ?? item.base_price_paise,
          addons: [],
          quantity: 1,
        },
      ];
    });
  }

  function changeLineQty(uid: string, delta: number) {
    setCartLines((prev) =>
      prev
        .map((l) => (l.uid === uid ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  }

  async function handleHoldBill() {
    if (cartLines.length === 0) return;
    const db = getPosLocalDb();
    await db.draft_carts.put({
      id: generateUuidV7(),
      label: selectedCustomer?.name ?? `Walk-in (${cartLines.length} items)`,
      customer_id: selectedCustomerId,
      customer_name: selectedCustomer?.name ?? null,
      check_in_id: selectedCheckInId,
      items_json: JSON.stringify(cartLines),
      coupon_id: appliedCoupon?.id ?? null,
      selected_discount_override_json: discountOverrideKey,
      updated_at: new Date().toISOString(),
    });
    clearCart();
    loadData();
  }

  async function resumeHeldBill(draft: DraftCartRecord) {
    const db = getPosLocalDb();
    try {
      setCartLines(JSON.parse(draft.items_json) as CartLine[]);
      setSelectedCustomerId(draft.customer_id);
      setSelectedCheckInId(draft.check_in_id);
      setDiscountOverrideKey(draft.selected_discount_override_json || "auto");
    } catch {
      // ignore
    }
    await db.draft_carts.delete(draft.id);
    setShowHeldDrawer(false);
    loadData();
  }

  function clearCart() {
    setCartLines([]);
    setSelectedCustomerId(null);
    setSelectedCheckInId(null);
    setAppliedCoupon(null);
    setCouponError(null);
    setDiscountOverrideKey("auto");
    getPosLocalDb().draft_carts.delete(ACTIVE_DRAFT_ID).catch(() => {});
  }

  async function handleDismissCheckIn(id: string) {
    const db = getPosLocalDb();
    const resolvedAt = new Date().toISOString();
    await db.transaction("rw", [db.check_ins, db.sync_outbox, db.sync_meta], async () => {
      await db.check_ins.update(id, { status: "dismissed", resolved_at: resolvedAt });
      await enqueueOutboxEvent(db, "check_in", "update", { id, status: "dismissed", resolved_at: resolvedAt });
    });
    await refreshSyncStatus();
    loadData();
  }

  async function handleScanResult(raw: string) {
    const db = getPosLocalDb();
    const token = raw.includes("/c/") ? raw.split("/c/").pop()?.split("?")[0] ?? raw : raw;
    if (scannerMode === "card") {
      const card = await db.customer_cards.where("qr_token").equals(token).first();
      if (!card || card.status !== "active") {
        setCouponError(card ? "This card is blocked or replaced." : "QR card not found.");
      } else {
        setSelectedCustomerId(card.customer_id);
        setCouponError(null);
      }
    } else if (scannerMode === "coupon") {
      const coupon = await db.coupons.where("token").equals(token).first();
      if (!coupon) {
        setCouponError("Coupon code not found.");
      } else if (coupon.status === "used") {
        const dt = coupon.used_at ? new Date(coupon.used_at).toLocaleDateString("en-IN") : "";
        setCouponError(`Already used${dt ? ` on ${dt}` : ""}.`);
      } else if (coupon.status === "disabled") {
        setCouponError("This coupon has been disabled.");
      } else if (new Date(coupon.expires_at).getTime() < Date.now()) {
        setCouponError("This coupon has expired.");
      } else {
        setAppliedCoupon(coupon);
        setCouponError(null);
      }
    }
    setScannerMode(null);
  }

  async function handleQuickAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    try {
      const { customer } = await createCustomerLocal({
        name: newCustName,
        phone: newCustPhone.trim(),
        channel: "keypad",
        consentOffers: true,
        issueCard: false,
      });
      setSelectedCustomerId(customer.id);
      setNewCustName("");
      setNewCustPhone("");
      setShowAddCustomer(false);
      await refreshSyncStatus();
      void triggerSync();
      await loadData();
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Could not add customer.");
    }
  }

  async function handleGenerateBill() {
    if (cartLines.length === 0 || paying) return;
    setPaying(true);
    setCouponError(null);
    try {
      const discountChoice: AppliedDiscountChoice | null = activeDiscount
        ? {
            sourceType: activeDiscount.sourceType,
            sourceId: activeDiscount.sourceId,
            label: activeDiscount.label,
            discountPaise: activeDiscount.discountPaise,
          }
        : null;

      const result = await savePaidBillAtomic({
        cartLines,
        customerId: selectedCustomerId,
        checkInId: selectedCheckInId,
        discount: discountChoice,
        paymentMethod: "cash",
        cashReceivedPaise: taxSummary.totalPaise,
        upiRefNote: null,
        activeDraftId: ACTIVE_DRAFT_ID,
      });

      const updatedCustomer = selectedCustomerId
        ? await getPosLocalDb().customers.get(selectedCustomerId)
        : null;

      const billText = buildWhatsAppBillText({
        shopName: result.bill.shop_name_snapshot,
        gstin: result.bill.shop_gstin_snapshot,
        gstMode: result.bill.gst_mode,
        billNumber: result.bill.bill_number,
        dateFormatted: new Date(result.bill.paid_at).toLocaleString("en-IN"),
        tokenNumber: result.bill.token_number,
        lines: result.lines.map((l) => ({
          name: l.item_name_snapshot,
          size: l.size_name_snapshot,
          qty: l.quantity,
          lineTotalPaise: l.line_total_paise,
        })),
        subtotalPaise: result.bill.subtotal_paise,
        discountLabel: result.bill.discount_label_snapshot,
        discountPaise: result.bill.discount_paise,
        cgstPaise: result.bill.cgst_paise,
        sgstPaise: result.bill.sgst_paise,
        roundOffPaise: result.bill.round_off_paise,
        totalPaise: result.bill.total_paise,
        stickerCount: updatedCustomer?.current_stickers ?? null,
        boardSize: settings?.sticker_board_size ?? 10,
      });

      const waUrl = buildWhatsAppUrl(result.bill.customer_phone_snapshot, billText);

      setLastResult({
        bill: result.bill,
        lines: result.lines,
        stickerCount: updatedCustomer?.current_stickers ?? null,
        waUrl,
      });
      setCartLines([]);
      setSelectedCustomerId(null);
      setSelectedCheckInId(null);
      setAppliedCoupon(null);
      setDiscountOverrideKey("auto");
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Failed to save bill.");
    } finally {
      setPaying(false);
    }
  }

  async function markWaOpened(billId: string) {
    await getPosLocalDb().bills.update(billId, {
      whatsapp_status: "opened",
      whatsapp_opened_at: new Date().toISOString(),
    });
  }

  const arrivedWithCust = checkIns.filter((ci) => customers.some((c) => c.id === ci.customer_id));

  return (
    <main className="flex h-full min-h-0 flex-1 flex-col">
      {/* Clean Header */}
      <header className="no-print flex h-13 shrink-0 items-center justify-between border-b border-pos-border bg-pos-surface px-4">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-pos-ink">Billing</h1>
          <span className="rounded-lg bg-pos-bg px-2.5 py-1 text-xs font-semibold text-pos-muted tabular-nums">
            Next: {nextBillPreview}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-800 tabular-nums">
            Today: {formatInr(todaySummary.totalPaise)} ({todaySummary.billCount} bills)
          </span>
          {heldBills.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHeldDrawer(true)}
              className="rounded-lg bg-pos-warning-bg px-3 py-1.5 text-xs font-bold text-pos-warning"
            >
              Held ({heldBills.length})
            </button>
          )}
        </div>
        <Link
          href="/admin/bills"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-bg px-3.5 text-xs font-bold text-pos-ink hover:border-pos-primary"
        >
          <History className="h-4 w-4 text-pos-primary" />
          Past Bills
        </Link>
      </header>

      {couponError && (
        <div className="no-print flex items-center justify-between bg-pos-danger-bg px-4 py-2 text-xs font-semibold text-pos-danger">
          <span>{couponError}</span>
          <button type="button" onClick={() => setCouponError(null)} aria-label="Dismiss alert">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3-Column Landscape Grid */}
      <div className="no-print grid min-h-0 flex-1 grid-cols-[24%_46%_30%]">
        {/* LEFT: Customer Picker (Arrived + All Registered Customers) */}
        <section
          aria-label="Select Customer"
          className="flex min-h-0 flex-col border-r border-pos-border bg-pos-surface p-3"
        >
          <div className="mb-2 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-pos-muted" />
              <input
                type="search"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Search name or phone..."
                aria-label="Search customer"
                className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg pr-2 pl-9 text-xs font-medium text-pos-ink"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerMode("card")}
              title="Scan Customer QR"
              aria-label="Scan QR card"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-pos-border bg-pos-bg text-pos-ink hover:border-pos-primary"
            >
              <QrCode className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(null);
                setSelectedCheckInId(null);
              }}
              className={[
                "min-h-[44px] rounded-[10px] border px-2 text-xs font-bold transition",
                selectedCustomerId === null
                  ? "border-pos-primary bg-pos-primary text-white"
                  : "border-pos-border bg-pos-bg text-pos-ink",
              ].join(" ")}
            >
              Walk-in
            </button>
            <button
              type="button"
              onClick={() => setShowAddCustomer(true)}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-pos-primary/40 bg-pos-primary/10 px-2 text-xs font-bold text-pos-primary"
            >
              <UserPlus className="h-4 w-4" />
              New
            </button>
          </div>

          {authRequired && (
            <div className="mb-2 rounded-[10px] border border-pos-warning/40 bg-pos-warning-bg p-3 text-center">
              <p className="text-[11px] font-bold text-pos-warning">
                Sign in once to show registered customers
              </p>
              <Link
                href="/admin/login"
                className="mt-2 inline-flex min-h-[34px] items-center justify-center rounded-[8px] bg-pos-ink px-3 text-[11px] font-bold text-white"
              >
                Sign In →
              </Link>
            </div>
          )}

          <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
            {/* Arrived at Shop */}
            {!custSearch.trim() && arrivedWithCust.length > 0 && (
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wide text-pos-primary">
                  Arrived Now ({arrivedWithCust.length})
                </p>
                <ul className="space-y-1.5">
                  {arrivedWithCust.map((ci) => {
                    const cust = customers.find((c) => c.id === ci.customer_id);
                    if (!cust) return null;
                    const rewCount = rewards.filter((r) => r.customer_id === cust.id && r.status === "ready").length;
                    const waitedMin =
                      loadedAtMs > 0
                        ? Math.max(0, Math.floor((loadedAtMs - new Date(ci.checked_in_at).getTime()) / 60000))
                        : 0;
                    const isPicked = selectedCustomerId === cust.id;
                    return (
                      <li key={ci.id} className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomerId(cust.id);
                            setSelectedCheckInId(ci.id);
                          }}
                          className={[
                            "flex w-full items-center gap-2.5 rounded-[10px] border p-2 pr-8 text-left transition",
                            isPicked
                              ? "border-pos-primary bg-pos-primary/10 ring-1 ring-pos-primary"
                              : "border-pos-primary/30 bg-emerald-50/40 hover:border-pos-primary",
                          ].join(" ")}
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${avatarColor(cust.id)}`}
                          >
                            {getInitials(cust.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-pos-ink">{cust.name}</p>
                            <p className="flex items-center gap-1.5 text-[11px] text-pos-muted tabular-nums">
                              <span>{cust.phone ?? "QR"}</span>
                              <span>·</span>
                              <span className="font-semibold text-amber-600">
                                ⭐ {cust.current_stickers}/{settings?.sticker_board_size ?? 10}
                              </span>
                              <span>· {waitedMin}m</span>
                              {rewCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 font-bold text-pos-primary">
                                  <Gift className="h-3 w-3" /> {rewCount}
                                </span>
                              )}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Dismiss ${cust.name}`}
                          onClick={() => handleDismissCheckIn(ci.id)}
                          className="absolute top-2.5 right-1.5 flex h-7 w-7 items-center justify-center rounded text-pos-muted hover:text-pos-danger"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* All Registered / Searchable Customers */}
            <div>
              <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wide text-pos-muted">
                {custSearch.trim()
                  ? `Matches (${filteredCustomers.length})`
                  : `Registered Customers (${customers.length})`}
              </p>
              {filteredCustomers.length === 0 ? (
                <p className="rounded-[10px] border border-dashed border-pos-border p-4 text-center text-xs text-pos-muted">
                  No customers found
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {filteredCustomers.slice(0, 40).map((c) => {
                    const isPicked = selectedCustomerId === c.id;
                    const rewCount = rewards.filter((r) => r.customer_id === c.id && r.status === "ready").length;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomerId(c.id);
                            setSelectedCheckInId(null);
                          }}
                          className={[
                            "flex w-full items-center gap-2.5 rounded-[10px] border p-2 text-left transition",
                            isPicked
                              ? "border-pos-primary bg-pos-primary/10 ring-1 ring-pos-primary"
                              : "border-pos-border bg-pos-surface hover:border-pos-primary",
                          ].join(" ")}
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${avatarColor(c.id)}`}
                          >
                            {getInitials(c.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-pos-ink">{c.name}</p>
                            <p className="flex items-center gap-1.5 text-[11px] text-pos-muted tabular-nums">
                              <span>{c.phone ?? "Card"}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                {c.current_stickers}/{settings?.sticker_board_size ?? 10}
                              </span>
                              {rewCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 font-bold text-pos-primary">
                                  <Gift className="h-3 w-3" /> Free!
                                </span>
                              )}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* MIDDLE: Visual Juice Cards (No Categories, No Add-ons) */}
        <section aria-label="Juices" className="flex min-h-0 flex-col p-3">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-pos-muted" />
            <input
              type="search"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Search juice..."
              aria-label="Search juices"
              className="h-12 w-full rounded-[12px] border border-pos-border bg-pos-surface pr-3 pl-10 text-sm font-medium"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 overflow-y-auto pr-0.5 sm:grid-cols-3">
            {filteredItems.map((item) => {
              const qtyInCart = cartQtyByItemId.get(item.id) ?? 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.is_sold_out}
                  onClick={() => addJuiceDirectly(item)}
                  className={[
                    "relative flex flex-col overflow-hidden rounded-[14px] border text-left transition shadow-sm",
                    item.is_sold_out
                      ? "cursor-not-allowed border-pos-border bg-pos-bg opacity-55"
                      : qtyInCart > 0
                        ? "border-pos-primary bg-pos-surface ring-2 ring-pos-primary/30 active:scale-[0.98]"
                        : "border-pos-border bg-pos-surface hover:border-pos-primary active:scale-[0.98]",
                  ].join(" ")}
                >
                  <JuiceVisual
                    name={item.name}
                    photoUrl={item.photo_url}
                    className="h-24 w-full"
                    iconSize="h-14 w-14"
                  />
                  {qtyInCart > 0 && (
                    <span className="absolute top-2 right-2 rounded-full bg-pos-primary px-2.5 py-0.5 text-xs font-extrabold text-white shadow">
                      ×{qtyInCart}
                    </span>
                  )}
                  {item.is_sold_out && (
                    <span className="absolute top-2 left-2 rounded-md bg-pos-danger px-2 py-0.5 text-[10px] font-bold text-white">
                      Sold Out
                    </span>
                  )}
                  <div className="flex flex-1 flex-col justify-between p-2.5">
                    <span className="text-sm font-bold leading-snug text-pos-ink line-clamp-2">
                      {item.name}
                    </span>
                    <span className="mt-1 text-base font-extrabold text-pos-primary tabular-nums">
                      {formatInr(item.base_price_paise)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* RIGHT: Current Bill */}
        <section
          aria-label="Current bill"
          className="flex min-h-0 flex-col border-l border-pos-border bg-pos-surface p-3"
        >
          <div className="mb-2 flex items-center justify-between border-b border-pos-border pb-2.5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-pos-muted">Bill For</p>
              <p className="truncate text-sm font-bold text-pos-ink">
                {selectedCustomer ? selectedCustomer.name : "Walk-in Customer"}
              </p>
              {selectedCustomer?.phone && (
                <p className="text-[11px] text-pos-muted tabular-nums">{selectedCustomer.phone}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setScannerMode("coupon")}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-bg px-2.5 text-xs font-bold text-pos-ink"
            >
              <TicketPercent className="h-4 w-4 text-pos-primary" />
              Coupon
            </button>
          </div>

          <ul className="flex flex-1 flex-col gap-2 overflow-y-auto py-1">
            {cartLines.length === 0 ? (
              <li className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-pos-muted">
                <span>Tap any juice photo to add to bill</span>
              </li>
            ) : (
              cartLines.map((line) => {
                const unitPrice = line.unitBasePricePaise;
                return (
                  <li
                    key={line.uid}
                    className="flex items-center justify-between gap-2 rounded-[12px] border border-pos-border bg-pos-bg p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-pos-ink">{line.menuItemName}</p>
                      <p className="text-[11px] text-pos-muted tabular-nums">
                        {formatInr(unitPrice)} × {line.quantity} ={" "}
                        <strong className="text-pos-ink">{formatInr(unitPrice * line.quantity)}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.uid, -1)}
                        aria-label={`Decrease ${line.menuItemName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-pos-border bg-pos-surface"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold tabular-nums">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.uid, 1)}
                        aria-label={`Increase ${line.menuItemName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-pos-border bg-pos-surface"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>

          {/* Offer Selector */}
          {offerEval.candidates.length > 0 && (
            <div className="mt-1 border-t border-pos-border pt-2">
              <label className="text-[11px] font-bold text-pos-primary">
                Offer Applied
                <select
                  value={discountOverrideKey}
                  onChange={(e) => setDiscountOverrideKey(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2 text-xs font-semibold text-pos-ink"
                >
                  <option value="auto">
                    Best: {offerEval.best?.label} (-{formatInr(offerEval.best?.discountPaise ?? 0)})
                  </option>
                  {offerEval.candidates.map((c) => (
                    <option key={`${c.sourceType}:${c.sourceId}`} value={`${c.sourceType}:${c.sourceId}`}>
                      {c.label} (-{formatInr(c.discountPaise)})
                    </option>
                  ))}
                  <option value="none">No discount</option>
                </select>
              </label>
            </div>
          )}

          <div className="mt-2 space-y-1 border-t border-pos-border pt-2 text-xs">
            <div className="flex justify-between text-pos-muted tabular-nums">
              <span>Subtotal</span>
              <span>{formatInr(taxSummary.subtotalPaise, { showZeroDecimals: true })}</span>
            </div>
            {taxSummary.discountPaise > 0 && (
              <div className="flex justify-between font-bold text-pos-primary tabular-nums">
                <span className="truncate pr-2">{activeDiscount?.label ?? "Discount"}</span>
                <span>-{formatInr(taxSummary.discountPaise, { showZeroDecimals: true })}</span>
              </div>
            )}
            {settings?.gst_mode === "regular" && (
              <div className="flex justify-between text-pos-muted tabular-nums">
                <span>GST</span>
                <span>{formatInr(taxSummary.cgstPaise + taxSummary.sgstPaise, { showZeroDecimals: true })}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-pos-border pt-2">
              <span className="text-base font-bold text-pos-ink">Total</span>
              <span className="text-2xl font-extrabold tracking-tight text-pos-ink tabular-nums">
                {formatInr(taxSummary.totalPaise, { showZeroDecimals: true })}
              </span>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={cartLines.length === 0}
              onClick={handleHoldBill}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-bg text-xs font-bold text-pos-ink disabled:opacity-50"
            >
              <PauseCircle className="h-4 w-4" />
              Hold
            </button>
            <button
              type="button"
              disabled={cartLines.length === 0}
              onClick={clearCart}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] border border-pos-danger/30 bg-pos-danger-bg text-xs font-bold text-pos-danger disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Clear
            </button>
          </div>

          <button
            type="button"
            disabled={cartLines.length === 0 || paying}
            onClick={handleGenerateBill}
            className="mt-2 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[12px] bg-pos-primary px-4 text-base font-extrabold text-white shadow-sm hover:bg-pos-primary-hover disabled:opacity-50"
          >
            <ReceiptIndianRupee className="h-5 w-5" />
            {paying ? "Making Bill..." : `Make Bill · ${formatInr(taxSummary.totalPaise)}`}
          </button>
        </section>
      </div>

      {/* Printable Invoice Slip Modal */}
      {lastResult && (
        <InvoiceSlipModal
          bill={lastResult.bill}
          lines={lastResult.lines}
          settings={settings}
          stickerCount={lastResult.stickerCount}
          waUrl={lastResult.waUrl}
          onMarkWaOpened={() => markWaOpened(lastResult.bill.id)}
          onClose={() => setLastResult(null)}
          closeLabel="New Bill"
        />
      )}

      {/* Quick Add Customer Modal */}
      {showAddCustomer && (
        <div className="no-print fixed inset-0 z-40 flex items-center justify-center bg-pos-ink/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleQuickAddCustomer} className="w-full max-w-sm rounded-[14px] border border-pos-border bg-pos-surface p-5">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-bold">Add New Customer</h2>
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                aria-label="Close"
                className="h-9 w-9 rounded-[8px] border border-pos-border flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold">
              Customer Name
              <input
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="e.g. Ramesh"
                className="h-11 rounded-[10px] border border-pos-border px-3 text-sm"
              />
            </label>
            <label className="mt-3 flex flex-col gap-1 text-xs font-bold">
              Mobile Number (10 digits)
              <input
                required
                inputMode="numeric"
                pattern="[6-9][0-9]{9}"
                maxLength={10}
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210"
                className="h-11 rounded-[10px] border border-pos-border px-3 text-sm tabular-nums"
              />
            </label>
            <button type="submit" className="mt-4 h-12 w-full rounded-[10px] bg-pos-primary text-sm font-bold text-white">
              Save &amp; Select Customer
            </button>
          </form>
        </div>
      )}

      {/* Held Bills Drawer */}
      {showHeldDrawer && (
        <div className="no-print fixed inset-0 z-40 flex items-center justify-center bg-pos-ink/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-[14px] border border-pos-border bg-pos-surface p-5">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-bold">Held Bills ({heldBills.length})</h2>
              <button
                type="button"
                onClick={() => setShowHeldDrawer(false)}
                aria-label="Close"
                className="h-9 w-9 rounded-[8px] border border-pos-border flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2">
              {heldBills.map((d) => (
                <li key={d.id} className="flex items-center justify-between rounded-[10px] border border-pos-border p-3">
                  <div>
                    <p className="text-sm font-semibold">{d.label}</p>
                    <p className="text-xs text-pos-muted">{new Date(d.updated_at).toLocaleTimeString("en-IN")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => resumeHeldBill(d)}
                    className="h-10 rounded-[8px] bg-pos-primary px-3 text-xs font-bold text-white"
                  >
                    Open Bill
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {scannerMode && (
        <QrScannerModal
          title={scannerMode === "card" ? "Scan Customer QR Card" : "Scan Coupon QR"}
          onScan={handleScanResult}
          onClose={() => setScannerMode(null)}
        />
      )}
    </main>
  );
}
