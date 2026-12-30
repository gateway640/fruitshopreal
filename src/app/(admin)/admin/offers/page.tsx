"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  Ban,
  Check,
  Copy,
  Download,
  Edit3,
  Gift,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Smartphone,
  Star,
  TicketPlus,
  X,
} from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { ColorfulQr } from "@/components/shared/ColorfulQr";
import { formatInr, rupeesToPaise } from "@/lib/domain/money";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import {
  disableCouponLocal,
  enqueueEntitySync,
  generateCouponBatchLocal,
} from "@/lib/offline/repository";
import { broadcastSyncPulse } from "@/lib/offline/saved-coupons";
import { downloadQrSheet4Png, downloadQrStickerPng } from "@/lib/qr/download-qr-png";
import type {
  CouponRecord,
  OfferRuleRecord,
  ShopSettingsRecord,
} from "@/lib/types/domain";

function UniqueStickerCard({
  svgId,
  shopName,
  logoUrl,
  tagline,
  qrValue,
  boardSize,
  rewardText,
  reasonText,
  expiryText,
  compact = false,
}: {
  svgId: string;
  shopName: string;
  logoUrl?: string | null;
  tagline?: string | null;
  qrValue: string;
  boardSize: number;
  rewardText?: string | null;
  reasonText?: string | null;
  expiryText?: string | null;
  compact?: boolean;
}) {
  const isOneTime = Boolean(rewardText);

  return (
    <div
      className={[
        "relative flex flex-col items-center justify-between overflow-hidden rounded-[22px] border-2 bg-white text-center shadow-md print:shadow-none break-inside-avoid",
        isOneTime ? "border-rose-400" : "border-emerald-500",
        compact
          ? "min-h-[396px] w-full p-3"
          : "min-h-[536px] w-full max-w-[360px]",
      ].join(" ")}
    >
      <div
        className={[
          "w-full text-center text-white",
          isOneTime
            ? "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500"
            : "bg-gradient-to-r from-emerald-600 via-teal-500 to-lime-500",
          compact ? "-mx-3 -mt-3 px-3 py-2.5" : "px-5 py-4",
        ].join(" ")}
      >
        <div className="mb-1.5 flex items-center justify-center">
          <BrandLogo
            src={logoUrl}
            alt={shopName}
            size={compact ? 36 : 52}
            className="rounded-xl bg-cream p-0.5 shadow-md"
          />
        </div>
        <h3
          className={
            compact
              ? "text-xs font-black uppercase tracking-wide"
              : "text-lg font-black uppercase tracking-wide"
          }
        >
          {shopName}
        </h3>
        {!compact && tagline && <p className="text-[11px] font-semibold opacity-95">{tagline}</p>}
      </div>

      <div className={compact ? "w-full px-1 pt-1" : "w-full px-4 pt-2"}>
        {isOneTime ? (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
              <Gift className="h-3 w-3 text-amber-600" />
              {rewardText}
            </span>
            {reasonText && (
              <p className="text-xs font-extrabold text-gray-800">{reasonText}</p>
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100 px-3 py-0.5 text-[11px] font-black text-emerald-800">
            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
            {boardSize} STAMPS = 1 FREE JUICE!
          </span>
        )}
      </div>

      <div className={compact ? "my-1.5" : "my-2"}>
        <ColorfulQr
          svgId={svgId}
          value={qrValue}
          theme={isOneTime ? "gift" : "shop"}
          size={compact ? 104 : 148}
          logoSrc={logoUrl}
        />
      </div>

      <div className={compact ? "w-full space-y-1 pb-0.5" : "w-full space-y-2 px-4 pb-4"}>
        {isOneTime ? (
          <>
            <p className="inline-block rounded-full bg-gray-900 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
              GIFT QR · SHOW AT COUNTER
            </p>
            {expiryText && (
              <p className="text-[10px] font-semibold text-gray-500">Valid till {expiryText}</p>
            )}
          </>
        ) : (
          <>
            <p className="inline-block rounded-full bg-emerald-800 px-4 py-1 text-[10px] font-black uppercase tracking-wider text-white">
              Scan with Phone Camera
            </p>
            <div className="grid grid-cols-3 gap-1.5 rounded-[12px] bg-emerald-50 p-2 text-center">
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <QrCode className="h-3 w-3" />
                </div>
                <span className="text-[10px] font-bold text-gray-900">1. Scan</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-white">
                  <Smartphone className="h-3 w-3" />
                </div>
                <span className="text-[10px] font-bold text-gray-900">2. Join</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white">
                  <Gift className="h-3 w-3" />
                </div>
                <span className="text-[10px] font-bold text-gray-900">3. Rewards</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function AdminOffersPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [settings, setSettings] = useState<ShopSettingsRecord | null>(null);
  const [rules, setRules] = useState<OfferRuleRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);

  const [tab, setTab] = useState<"shop_qr" | "coupons" | "offers">("shop_qr");
  const [shopQrLayout, setShopQrLayout] = useState<"counter" | "sheet4">("counter");
  const [couponFilter, setCouponFilter] = useState<"ready" | "used" | "other">("ready");
  const [showAllCoupons, setShowAllCoupons] = useState(false);

  const [batchName, setBatchName] = useState("VIP Customer Gift");
  const [discType, setDiscType] = useState<"percent" | "flat">("percent");
  const [discVal, setDiscVal] = useState("20");
  const [qty, setQty] = useState("4");
  const [daysValid, setDaysValid] = useState("30");
  const [minBillRs, setMinBillRs] = useState("0");
  const [maxDiscRs, setMaxDiscRs] = useState("");

  const [editingRule, setEditingRule] = useState<OfferRuleRecord | null>(null);
  const [isNewRule, setIsNewRule] = useState(false);

  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, r, c] = await Promise.all([
      db.shop_settings.get(1),
      db.offer_rules.toArray(),
      db.coupons.toArray(),
    ]);
    setSettings(s ?? null);
    setRules(r.sort((a, b) => a.offer_type.localeCompare(b.offer_type) || a.name.localeCompare(b.name)));
    setCoupons(c.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    setLoadedAtMs(Date.now());
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );
  const isLocalOrigin = origin.includes("localhost") || origin.includes("127.0.0.1");
  const shopQrUrl = `${origin}/?src=shop_qr`;
  const shopName = settings?.shop_name ?? "Sip n Smile";
  const boardSize = settings?.sticker_board_size ?? 10;

  async function handleGenerateBatch(e: React.FormEvent) {
    e.preventDefault();
    const expiresAtIso = new Date(Date.now() + Number(daysValid || 30) * 86400000).toISOString();
    const { coupons: created } = await generateCouponBatchLocal({
      name: batchName,
      discountType: discType,
      discountValue:
        discType === "percent"
          ? Math.round(Number(discVal) * 100)
          : rupeesToPaise(Number(discVal)),
      minBillPaise: rupeesToPaise(Math.max(0, Number(minBillRs || 0))),
      maxDiscountPaise: maxDiscRs.trim() ? rupeesToPaise(Math.max(1, Number(maxDiscRs))) : null,
      quantity: Math.min(100, Math.max(1, Number(qty || 1))),
      expiresAtIso,
    });
    setNotice(
      `Created 1 shared Gift QR valid for ${created[0]?.max_uses ?? Number(qty || 1)} ${
        Number(qty || 1) === 1 ? "person" : "people"
      } and queued cloud sync!`
    );
    setCouponFilter("ready");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRule || !editingRule.name.trim()) return;
    const updated: OfferRuleRecord = {
      ...editingRule,
      name: editingRule.name.trim(),
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().offer_rules.put(updated);
    await enqueueEntitySync("offer_rule", "upsert", updated as unknown as Record<string, unknown>);
    setEditingRule(null);
    setIsNewRule(false);
    setNotice(
      updated.offer_type === "sticker_milestone"
        ? `Saved "${updated.name}" — Customer Sticker Board will update automatically.`
        : `Saved offer "${updated.name}".`
    );
    await refreshSyncStatus();
    void triggerSync();
    broadcastSyncPulse("offer_rule_updated");
    bumpRevision();
  }

  const effectiveStatus = (c: CouponRecord) =>
    c.status === "unused" && loadedAtMs > 0 && new Date(c.expires_at).getTime() < loadedAtMs
      ? "expired"
      : c.status;

  const readyCoupons = coupons.filter((c) => effectiveStatus(c) === "unused");
  const filteredCoupons = coupons.filter((c) => {
    const st = effectiveStatus(c);
    if (couponFilter === "ready") return st === "unused";
    if (couponFilter === "used") return st === "used";
    return st === "expired" || st === "disabled";
  });

  return (
    <main className="p-4 sm:p-5 space-y-5">
      {/* Header + 3 Clean Tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">QR Stickers &amp; Offers</h1>
          <p className="text-xs text-pos-muted">
            Simple tabs: Shop QR posters, One-time gift stickers, and automatic offers.
          </p>
        </div>
        {tab !== "offers" && (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-pos-ink px-4 text-xs font-extrabold text-white shadow-sm"
          >
            <Printer className="h-4 w-4" />
            Print View
          </button>
        )}
      </div>

      <div className="no-print flex flex-wrap gap-2 border-b border-pos-border pb-3">
        {[
          { id: "shop_qr", label: "Shop QR Standee" },
          { id: "coupons", label: `Gift QR Coupons (${readyCoupons.length})` },
          { id: "offers", label: `Auto Offers (${rules.filter((r) => r.is_active).length} ON)` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as "shop_qr" | "coupons" | "offers")}
            className={[
              "h-10 rounded-[10px] px-4 text-xs font-extrabold transition",
              tab === t.id
                ? "bg-pos-primary text-white shadow-sm"
                : "border border-pos-border bg-pos-surface text-pos-ink hover:border-pos-primary",
            ].join(" ")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="no-print rounded-[10px] bg-pos-primary/10 px-3.5 py-2.5 text-xs font-bold text-pos-primary">
          {notice}
        </p>
      )}
      {isLocalOrigin && tab !== "offers" && (
        <p className="no-print rounded-[10px] border border-pos-warning/40 bg-pos-warning-bg px-3.5 py-2 text-xs font-semibold text-pos-warning">
          Tip: You are on <code>localhost</code>. Open via your LAN IP or live domain so customer phones can scan printed QRs.
        </p>
      )}

      {/* TAB 1: SHOP QR */}
      {tab === "shop_qr" && (
        <section className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShopQrLayout("counter")}
                className={`h-9 rounded-[8px] border px-3.5 text-xs font-bold ${
                  shopQrLayout === "counter"
                    ? "border-pos-primary bg-pos-primary/10 text-pos-primary"
                    : "border-pos-border bg-pos-surface"
                }`}
              >
                Counter Standee (Compact)
              </button>
              <button
                type="button"
                onClick={() => setShopQrLayout("sheet4")}
                className={`h-9 rounded-[8px] border px-3.5 text-xs font-bold ${
                  shopQrLayout === "sheet4"
                    ? "border-pos-primary bg-pos-primary/10 text-pos-primary"
                    : "border-pos-border bg-pos-surface"
                }`}
              >
                Table Stickers (4 per Page)
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                const payload = {
                  svgId: shopQrLayout === "counter" ? "shop-qr-standee" : "shop-qr-table-1",
                  filename:
                    shopQrLayout === "counter"
                      ? "sip-n-smile-shop-qr-a4.png"
                      : "sip-n-smile-table-stickers-4up-a4.png",
                  theme: "shop" as const,
                  shopName,
                  tagline: settings?.tagline ?? "Pressed fresh every glass",
                  logoUrl: settings?.logo_url,
                  badgeText: `${boardSize} STAMPS = 1 FREE JUICE!`,
                  boardSize,
                  footerTitle: "SCAN WITH PHONE CAMERA",
                  steps: ["Scan", "Join", "Rewards"],
                };
                const ok =
                  shopQrLayout === "counter"
                    ? await downloadQrStickerPng(payload)
                    : await downloadQrSheet4Png(payload);
                setNotice(ok ? "Downloaded colorful QR PNG!" : "Could not export PNG. Try again.");
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-primary px-4 text-xs font-extrabold text-white shadow-sm"
            >
              <Download className="h-4 w-4" />
              {shopQrLayout === "counter" ? "Download Colorful PNG" : "Download 4-up PNG Sheet"}
            </button>
          </div>
          <div className="print-only-root flex justify-center">
            {shopQrLayout === "counter" ? (
              <UniqueStickerCard
                svgId="shop-qr-standee"
                shopName={shopName}
                logoUrl={settings?.logo_url}
                tagline={settings?.tagline}
                qrValue={shopQrUrl}
                boardSize={boardSize}
              />
            ) : (
              <div className="grid w-full max-w-2xl grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((slot) => (
                  <UniqueStickerCard
                    key={slot}
                    svgId={`shop-qr-table-${slot}`}
                    shopName={shopName}
                    logoUrl={settings?.logo_url}
                    qrValue={shopQrUrl}
                    boardSize={boardSize}
                    compact
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: ONE-TIME GIFT QR COUPONS */}
      {tab === "coupons" && (
        <section className="grid gap-5 lg:grid-cols-[310px_1fr]">
          <form
            onSubmit={handleGenerateBatch}
            className="no-print h-fit space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-pos-ink">
              <TicketPlus className="h-5 w-5 text-amber-500" />
              New Gift QR Stickers
            </h2>
            <label className="block text-xs font-bold">
              Occasion / Name
              <input
                required
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="e.g. VIP Customer Gift"
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">
                Type
                <select
                  value={discType}
                  onChange={(e) => setDiscType(e.target.value as "percent" | "flat")}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2 text-xs"
                >
                  <option value="percent">% Off</option>
                  <option value="flat">₹ Off</option>
                </select>
              </label>
              <label className="text-xs font-bold">
                Value ({discType === "percent" ? "%" : "₹"})
                <input
                  required
                  type="number"
                  min="1"
                  value={discVal}
                  onChange={(e) => setDiscVal(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 text-xs font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Max People (Uses)
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Valid Days
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={daysValid}
                  onChange={(e) => setDaysValid(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 text-xs tabular-nums"
                />
              </label>
            </div>
            <details className="rounded-[8px] border border-pos-border bg-pos-bg p-2.5 text-xs">
              <summary className="cursor-pointer font-bold text-pos-muted">
                Optional limits (min bill / max discount)
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="font-bold">
                  Min Bill ₹
                  <input
                    type="number"
                    min="0"
                    value={minBillRs}
                    onChange={(e) => setMinBillRs(e.target.value)}
                    className="mt-1 h-9 w-full rounded-[6px] border border-pos-border bg-white px-2 tabular-nums"
                  />
                </label>
                <label className="font-bold">
                  Max Off ₹
                  <input
                    type="number"
                    min="0"
                    placeholder="No cap"
                    value={maxDiscRs}
                    onChange={(e) => setMaxDiscRs(e.target.value)}
                    className="mt-1 h-9 w-full rounded-[6px] border border-pos-border bg-white px-2 tabular-nums"
                  />
                </label>
              </div>
            </details>
            <p className="text-[11px] font-semibold text-pos-muted">
              Creates <strong>1 shared colorful QR</strong> that up to <strong>{Math.max(1, Number(qty || 1))}</strong> {Number(qty || 1) === 1 ? "person" : "people"} can redeem (once per customer).
            </p>
            <button
              type="submit"
              className="h-11 w-full rounded-[10px] bg-amber-500 text-xs font-extrabold text-white shadow-sm"
            >
              Create 1 Gift QR ({Math.max(1, Number(qty || 1))} {Number(qty || 1) === 1 ? "use" : "uses"})
            </button>
          </form>

          <div className="space-y-3">
            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {[
                  { id: "ready", label: `Ready (${readyCoupons.length})` },
                  {
                    id: "used",
                    label: `Used (${coupons.filter((c) => effectiveStatus(c) === "used").length})`,
                  },
                  {
                    id: "other",
                    label: `Expired/Off (${
                      coupons.filter((c) => ["expired", "disabled"].includes(effectiveStatus(c))).length
                    })`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCouponFilter(f.id as "ready" | "used" | "other")}
                    className={`h-9 rounded-[8px] border px-3 text-xs font-bold ${
                      couponFilter === f.id
                        ? "border-amber-500 bg-amber-50 text-amber-900"
                        : "border-pos-border bg-pos-surface text-pos-muted"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {filteredCoupons.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowAllCoupons((v) => !v)}
                  className="text-xs font-bold text-pos-primary underline"
                >
                  {showAllCoupons ? "Show 12" : `Show all (${filteredCoupons.length})`}
                </button>
              )}
            </div>

            {filteredCoupons.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-pos-border bg-pos-surface p-10 text-center text-xs text-pos-muted">
                No gift stickers in this tab yet.
              </div>
            ) : (
              <div className="print-only-root grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(showAllCoupons ? filteredCoupons : filteredCoupons.slice(0, 12)).map((cpn) => {
                  const eff = effectiveStatus(cpn);
                  const url = `${origin}/c/${cpn.token}`;
                  const rewardText =
                    cpn.discount_type === "percent"
                      ? `${cpn.discount_value / 100}% OFF`
                      : `${formatInr(cpn.discount_value)} OFF`;
                  const maxUses = Math.max(1, cpn.max_uses ?? 1);
                  const usedCount = Math.min(maxUses, Math.max(0, cpn.used_count ?? (eff === "used" ? maxUses : 0)));
                  const remainingUses = Math.max(0, maxUses - usedCount);
                  const pctUsed = Math.min(100, Math.round((usedCount / maxUses) * 100));
                  const usageLabel =
                    maxUses > 1 ? `${usedCount}/${maxUses} used · ${remainingUses} left` : "1 use only";
                  const waHref = `https://wa.me/?text=${encodeURIComponent(
                    `You received a ${rewardText} gift sticker at ${shopName} (${cpn.label})! Open to save it to your rewards dashboard: ${url}`
                  )}`;
                  return (
                    <div
                      key={cpn.id}
                      className="break-inside-avoid flex flex-col items-center justify-between overflow-hidden rounded-[18px] border-2 border-rose-300 bg-white pb-3 text-center shadow-sm"
                    >
                      <div className="flex w-full items-center justify-center gap-1.5 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-2.5 py-2.5 text-white">
                        <BrandLogo
                          src={settings?.logo_url}
                          alt={shopName}
                          size={24}
                          className="rounded-md bg-cream p-0.5"
                        />
                        <span className="truncate text-[11px] font-black uppercase tracking-wide">
                          {shopName}
                        </span>
                      </div>
                      <span className="mt-2.5 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-black text-amber-900">
                        {rewardText}
                      </span>
                      <p className="mt-1 w-full truncate px-2 text-xs font-extrabold text-pos-ink">
                        {cpn.label}
                      </p>
                      <div className="my-2.5">
                        <ColorfulQr
                          svgId={`coupon-qr-${cpn.id}`}
                          value={url}
                          theme="gift"
                          size={108}
                          logoSrc={settings?.logo_url}
                        />
                      </div>
                      <div className="w-full px-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              eff === "unused"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {eff === "unused" ? "Ready" : eff}
                          </span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums">
                            {usageLabel}
                          </span>
                        </div>
                        {maxUses > 1 && (
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500 transition-all"
                              style={{ width: `${pctUsed}%` }}
                            />
                          </div>
                        )}
                      </div>
                      <p className="mt-1 text-[10px] text-pos-muted">
                        Till {new Date(cpn.expires_at).toLocaleDateString("en-IN")}
                      </p>

                      {eff === "unused" && (
                        <div className="no-print mt-2 flex flex-wrap items-center justify-center gap-1 px-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await downloadQrStickerPng({
                                svgId: `coupon-qr-${cpn.id}`,
                                filename: `sip-n-smile-gift-${cpn.label}-${cpn.token.slice(0, 6)}.png`,
                                theme: "gift",
                                shopName,
                                tagline: settings?.tagline ?? "Pressed fresh every glass",
                                logoUrl: settings?.logo_url,
                                badgeText: rewardText,
                                subtitle: cpn.label,
                                footerTitle:
                                  maxUses > 1
                                    ? `LIMITED TO ${maxUses} PEOPLE · SHOW AT COUNTER`
                                    : "ONE-TIME GIFT QR · SHOW AT COUNTER",
                                footerSubtitle:
                                  maxUses > 1
                                    ? `${remainingUses} of ${maxUses} left · Valid till ${new Date(cpn.expires_at).toLocaleDateString("en-IN")}`
                                    : `Valid till ${new Date(cpn.expires_at).toLocaleDateString("en-IN")}`,
                                codeText: cpn.token,
                              });
                              if (ok) setNotice(`Downloaded mini-A4 colorful PNG for "${cpn.label}"!`);
                            }}
                            title="Download mini-A4 colorful gift sticker PNG"
                            className="inline-flex h-7 items-center gap-1 rounded bg-rose-600 px-2 text-[10px] font-bold text-white"
                          >
                            <Download className="h-3 w-3" /> Save
                          </button>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded bg-emerald-600 px-2 text-[10px] font-bold text-white"
                          >
                            <MessageCircle className="h-3 w-3" /> WA
                          </a>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(url);
                                setCopiedId(cpn.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              } catch {}
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded border border-pos-border bg-pos-bg px-2 text-[10px] font-bold text-pos-ink"
                          >
                            {copiedId === cpn.id ? (
                              <Check className="h-3 w-3 text-pos-primary" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedId === cpn.id ? "Copied" : "Link"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await disableCouponLocal(cpn.id);
                              await refreshSyncStatus();
                              void triggerSync();
                              bumpRevision();
                            }}
                            title="Disable coupon"
                            className="inline-flex h-7 items-center gap-1 rounded bg-pos-danger-bg px-2 text-[10px] font-bold text-pos-danger"
                          >
                            <Ban className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: AUTOMATIC OFFERS */}
      {tab === "offers" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-pos-muted">
              Only the single biggest offer applies per bill — saved rewards stay unused when a bigger offer beats them.
            </p>
            <button
              type="button"
              onClick={() => {
                setIsNewRule(true);
                setEditingRule({
                  id: generateUuidV7(),
                  name: "",
                  offer_type: "bill_amount",
                  discount_type: "percent",
                  discount_value: 1000,
                  min_bill_paise: 15000,
                  max_discount_paise: 10000,
                  validity_days: 30,
                  milestone_slot: null,
                  eligible_menu_item_ids: null,
                  birthday_days_before: 0,
                  birthday_days_after: 7,
                  priority: 15,
                  is_active: true,
                  starts_at: null,
                  ends_at: null,
                  description: null,
                });
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-primary px-4 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" /> Add Offer
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-full bg-pos-bg px-2 py-0.5 text-[10px] font-bold uppercase text-pos-muted">
                      {r.offer_type.replace("_", " ")}
                      {r.milestone_slot ? ` #${r.milestone_slot}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = { ...r, is_active: !r.is_active, updated_at: new Date().toISOString() };
                        await getPosLocalDb().offer_rules.put(updated);
                        await enqueueEntitySync(
                          "offer_rule",
                          "upsert",
                          updated as unknown as Record<string, unknown>
                        );
                        await refreshSyncStatus();
                        void triggerSync();
                        bumpRevision();
                      }}
                      className={`h-8 rounded-[8px] px-3 text-[11px] font-extrabold ${
                        r.is_active
                          ? "bg-pos-primary text-white"
                          : "border border-pos-border bg-pos-bg text-pos-muted"
                      }`}
                    >
                      {r.is_active ? "ON" : "OFF"}
                    </button>
                  </div>
                  <p className="mt-2 text-sm font-extrabold text-pos-ink">{r.name}</p>
                  <p className="mt-0.5 text-xs font-semibold text-pos-primary">
                    {r.discount_type === "percent"
                      ? `${r.discount_value / 100}% Off`
                      : r.discount_type === "flat"
                        ? `${formatInr(r.discount_value)} Off`
                        : "1 Free Juice"}
                    {r.min_bill_paise > 0 ? ` · Min ${formatInr(r.min_bill_paise)}` : ""}
                    {r.max_discount_paise ? ` · Max ${formatInr(r.max_discount_paise)}` : ""}
                  </p>
                  {r.offer_type === "sticker_milestone" && r.milestone_slot && (
                    <p className="mt-1 text-[11px] font-semibold text-pos-muted">
                      Shown on Customer Sticker Board (Slot #{r.milestone_slot})
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewRule(false);
                    setEditingRule(r);
                  }}
                  className="inline-flex h-9 w-fit items-center gap-1 rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs font-bold text-pos-ink"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Edit / Create Offer Rule Modal */}
      {editingRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveRule}
            className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-bold">{isNewRule ? "New Offer Rule" : "Edit Offer Rule"}</h2>
              <button
                type="button"
                onClick={() => {
                  setEditingRule(null);
                  setIsNewRule(false);
                }}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded border border-pos-border"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block text-xs font-bold">
              Offer Name
              <input
                required
                value={editingRule.name}
                onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                placeholder="e.g. 5th Sticker: 10% Off"
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs"
              />
            </label>
            <label className="block text-xs font-bold">
              Offer Type
              <select
                value={editingRule.offer_type}
                onChange={(e) => {
                  const nextType = e.target.value as OfferRuleRecord["offer_type"];
                  setEditingRule({
                    ...editingRule,
                    offer_type: nextType,
                    milestone_slot:
                      nextType === "sticker_milestone"
                        ? editingRule.milestone_slot ?? 5
                        : null,
                  });
                }}
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2 text-xs"
              >
                <option value="bill_amount">Bill-amount auto offer</option>
                <option value="sticker_milestone">Sticker Board milestone (e.g. 5th / 10th)</option>
                <option value="welcome">Welcome reward</option>
                <option value="referral_referrer">Referral reward</option>
                <option value="birthday">Birthday offer</option>
                <option value="custom">Custom rule</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="font-bold">
                Discount Type
                <select
                  value={editingRule.discount_type}
                  onChange={(e) =>
                    setEditingRule({
                      ...editingRule,
                      discount_type: e.target.value as OfferRuleRecord["discount_type"],
                    })
                  }
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2"
                >
                  <option value="percent">% Off</option>
                  <option value="flat">₹ Off</option>
                  <option value="free_item">Free Juice</option>
                </select>
              </label>
              {editingRule.discount_type !== "free_item" && (
                <label className="font-bold">
                  Value ({editingRule.discount_type === "percent" ? "%" : "₹"})
                  <input
                    type="number"
                    step="any"
                    min="0.5"
                    value={editingRule.discount_value / 100}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        discount_value: Math.max(1, Math.round(Number(e.target.value || 0) * 100)),
                      })
                    }
                    className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 tabular-nums"
                  />
                </label>
              )}
              <label className="font-bold">
                Min Bill (₹)
                <input
                  type="number"
                  min="0"
                  value={editingRule.min_bill_paise / 100}
                  onChange={(e) =>
                    setEditingRule({
                      ...editingRule,
                      min_bill_paise: rupeesToPaise(Number(e.target.value || 0)),
                    })
                  }
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 tabular-nums"
                />
              </label>
              <label className="font-bold">
                Max Discount (₹)
                <input
                  type="number"
                  min="0"
                  value={editingRule.max_discount_paise ? editingRule.max_discount_paise / 100 : ""}
                  placeholder="No cap"
                  onChange={(e) =>
                    setEditingRule({
                      ...editingRule,
                      max_discount_paise: e.target.value
                        ? rupeesToPaise(Number(e.target.value))
                        : null,
                    })
                  }
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 tabular-nums"
                />
              </label>
              <label className="font-bold">
                Valid Days
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={editingRule.validity_days}
                  onChange={(e) =>
                    setEditingRule({ ...editingRule, validity_days: Number(e.target.value || 30) })
                  }
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 tabular-nums"
                />
              </label>
              {editingRule.offer_type === "sticker_milestone" && (
                <label className="font-bold">
                  Sticker Slot #
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={editingRule.milestone_slot ?? ""}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        milestone_slot: Number(e.target.value || 1),
                      })
                    }
                    className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 tabular-nums"
                  />
                </label>
              )}
            </div>
            {editingRule.offer_type === "sticker_milestone" && (
              <p className="rounded-[8px] bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                Updates the Customer Sticker Board live &amp; unlocks on the next bill after reaching this slot.
              </p>
            )}
            <button
              type="submit"
              className="h-11 w-full rounded-[10px] bg-pos-primary text-xs font-extrabold text-white"
            >
              Save Offer
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
