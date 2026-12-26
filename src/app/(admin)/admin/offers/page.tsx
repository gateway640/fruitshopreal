"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Ban, Gift, Printer, QrCode, Smartphone, Star, TicketPlus } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { MangoIcon, OrangeIcon, PineappleIcon, WatermelonIcon } from "@/components/customer/FruitIllustrations";
import { formatInr, rupeesToPaise } from "@/lib/domain/money";
import { getPosLocalDb } from "@/lib/offline/db";
import { generateCouponBatchLocal, disableCouponLocal, enqueueEntitySync } from "@/lib/offline/repository";
import type { CouponRecord, OfferRuleRecord, ShopSettingsRecord } from "@/lib/types/domain";

function UniqueStickerCard({
  shopName,
  tagline,
  qrValue,
  boardSize,
  rewardText,
  reasonText,
  expiryText,
  compact = false,
}: {
  shopName: string;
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
        "relative flex flex-col items-center overflow-hidden rounded-[22px] border-2 bg-white text-center shadow-md print:shadow-none break-inside-avoid",
        isOneTime ? "border-amber-500" : "border-pos-primary",
        compact ? "p-4" : "w-full max-w-md",
      ].join(" ")}
    >
      {/* Branded Fruit Header */}
      <div
        className={[
          "w-full text-center text-white",
          isOneTime
            ? "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500"
            : "bg-gradient-to-r from-emerald-600 via-teal-500 to-lime-500",
          compact ? "-mx-4 -mt-4 mb-3 px-4 py-3" : "px-6 py-4",
        ].join(" ")}
      >
        <div className="flex items-center justify-center gap-2 mb-1">
          <MangoIcon className={compact ? "h-6 w-6" : "h-8 w-8"} />
          <WatermelonIcon className={compact ? "h-6 w-6" : "h-8 w-8"} />
          <OrangeIcon className={compact ? "h-6 w-6" : "h-8 w-8"} />
          {!compact && <PineappleIcon className="h-8 w-8" />}
        </div>
        <h3 className={compact ? "text-sm font-black uppercase tracking-wide" : "text-xl font-black uppercase tracking-wide"}>
          {shopName}
        </h3>
        {!compact && tagline && <p className="text-xs font-semibold opacity-95">{tagline}</p>}
      </div>

      {/* Reward / Reason Badge (Only on One-Time QRs) or Stamp Badge (Normal Shop QR) */}
      <div className={compact ? "px-1" : "px-6 pt-5"}>
        {isOneTime ? (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-black text-amber-900">
              <Gift className="h-3.5 w-3.5 text-amber-600" />
              {rewardText}
            </span>
            {reasonText && (
              <p className={compact ? "text-xs font-extrabold text-gray-800" : "text-sm font-extrabold text-gray-800"}>
                {reasonText}
              </p>
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-200 px-3.5 py-1 text-xs font-black text-emerald-800">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            {boardSize} STAMPS = 1 FREE JUICE!
          </span>
        )}
      </div>

      {/* Crisp QR Frame */}
      <div
        className={[
          "rounded-[18px] border-2 border-dashed bg-white shadow-sm",
          isOneTime ? "border-amber-400" : "border-emerald-400",
          compact ? "my-3 p-2.5" : "my-5 p-4",
        ].join(" ")}
      >
        <QRCodeSVG value={qrValue} size={compact ? 124 : 200} level="M" />
      </div>

      {/* Footer Instructions */}
      <div className={compact ? "w-full space-y-1" : "w-full px-6 pb-5 space-y-3"}>
        {isOneTime ? (
          <>
            <p className="rounded-full bg-gray-900 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white inline-block">
              ONE-TIME GIFT QR · SHOW AT COUNTER
            </p>
            {expiryText && (
              <p className="text-[10px] font-semibold text-gray-500">Valid till {expiryText}</p>
            )}
          </>
        ) : (
          <>
            <p className={compact ? "text-xs font-black text-gray-900" : "text-sm font-black text-gray-900"}>
              SCAN WITH PHONE CAMERA
            </p>
            <p className="text-[11px] font-medium text-gray-500">
              See Menu · Collect Stamps · Get Free Juice
            </p>
            {!compact && (
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-[14px] bg-emerald-50 p-3 text-center">
                <div className="flex flex-col items-center gap-1">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <QrCode className="h-4 w-4" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-900">1. Scan QR</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-white">
                    <Smartphone className="h-4 w-4" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-900">2. Enter Phone</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500 text-white">
                    <Star className="h-4 w-4 fill-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-900">3. Free Juice!</span>
                </div>
              </div>
            )}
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

  const [printMode, setPrintMode] = useState<"counter" | "sheet4" | "coupons">("counter");
  const [showAllCoupons, setShowAllCoupons] = useState(false);

  const [batchName, setBatchName] = useState("VIP Customer Gift");
  const [discType, setDiscType] = useState<"percent" | "flat">("percent");
  const [discVal, setDiscVal] = useState("20");
  const [qty, setQty] = useState("4");
  const [daysValid, setDaysValid] = useState("30");
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, r, c] = await Promise.all([
      db.shop_settings.get(1),
      db.offer_rules.toArray(),
      db.coupons.toArray(),
    ]);
    setSettings(s ?? null);
    setRules(r.sort((a, b) => a.offer_type.localeCompare(b.offer_type)));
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

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const isLocalOrigin = origin.includes("localhost") || origin.includes("127.0.0.1");
  const shopQrUrl = `${origin}/?src=shop_qr`;
  const shopName = settings?.shop_name ?? "FreshSip Juice Bar";
  const boardSize = settings?.sticker_board_size ?? 10;

  async function handleGenerateBatch(e: React.FormEvent) {
    e.preventDefault();
    const expiresAtIso = new Date(Date.now() + Number(daysValid || 30) * 86400000).toISOString();
    const { coupons: created } = await generateCouponBatchLocal({
      name: batchName,
      discountType: discType,
      discountValue: discType === "percent" ? Math.round(Number(discVal) * 100) : rupeesToPaise(Number(discVal)),
      minBillPaise: 0,
      maxDiscountPaise: null,
      quantity: Math.min(100, Math.max(1, Number(qty || 1))),
      expiresAtIso,
    });
    setNotice(`Created ${created.length} one-time QR stickers and queued cloud sync!`);
    setPrintMode("coupons");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  const readyCoupons = coupons.filter(
    (c) => c.status === "unused" && (loadedAtMs === 0 || new Date(c.expires_at).getTime() >= loadedAtMs)
  );

  return (
    <main className="p-4 sm:p-5 space-y-6">
      {/* Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">Shop QR Stickers &amp; Offers</h1>
          <p className="text-xs text-pos-muted">
            Print branded stickers for your shop counter, tables, or one-time gift coupons.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-12 items-center gap-2 rounded-[12px] bg-pos-ink px-5 text-sm font-extrabold text-white shadow-sm"
        >
          <Printer className="h-4 w-4" />
          Print Selected Stickers
        </button>
      </div>

      {notice && (
        <p className="no-print rounded-[10px] bg-pos-primary/10 px-3.5 py-2.5 text-xs font-bold text-pos-primary">
          {notice}
        </p>
      )}
      {isLocalOrigin && (
        <p className="no-print rounded-[10px] border border-pos-warning/40 bg-pos-warning-bg px-3.5 py-2 text-xs font-semibold text-pos-warning">
          Tip: You are on <code>localhost</code>. Printed QRs work on this device — deploy or open via your LAN IP so customer phones can scan them.
        </p>
      )}

      {/* Printable QR Sticker Designer */}
      <section className="space-y-4">
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPrintMode("counter")}
            className={[
              "h-10 rounded-[10px] border px-4 text-xs font-bold",
              printMode === "counter"
                ? "border-pos-primary bg-pos-primary text-white"
                : "border-pos-border bg-pos-surface text-pos-ink",
            ].join(" ")}
          >
            Counter Standee (1 Big)
          </button>
          <button
            type="button"
            onClick={() => setPrintMode("sheet4")}
            className={[
              "h-10 rounded-[10px] border px-4 text-xs font-bold",
              printMode === "sheet4"
                ? "border-pos-primary bg-pos-primary text-white"
                : "border-pos-border bg-pos-surface text-pos-ink",
            ].join(" ")}
          >
            Table Stickers (4 per Page)
          </button>
          <button
            type="button"
            onClick={() => setPrintMode("coupons")}
            className={[
              "h-10 rounded-[10px] border px-4 text-xs font-bold",
              printMode === "coupons"
                ? "border-amber-500 bg-amber-500 text-white"
                : "border-pos-border bg-pos-surface text-pos-ink",
            ].join(" ")}
          >
            One-Time Gift Stickers ({readyCoupons.length})
          </button>
        </div>

        {/* Sticker Preview / Print Area */}
        <div className="print-only-root flex justify-center">
          {printMode === "counter" && (
            <UniqueStickerCard
              shopName={shopName}
              tagline={settings?.tagline}
              qrValue={shopQrUrl}
              boardSize={boardSize}
            />
          )}

          {printMode === "sheet4" && (
            <div className="grid w-full max-w-3xl grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((slot) => (
                <UniqueStickerCard
                  key={slot}
                  shopName={shopName}
                  qrValue={shopQrUrl}
                  boardSize={boardSize}
                  compact
                />
              ))}
            </div>
          )}

          {printMode === "coupons" && (
            readyCoupons.length === 0 ? (
              <div className="w-full rounded-[14px] border border-dashed border-pos-border bg-pos-surface p-8 text-center text-xs text-pos-muted">
                No active one-time gift stickers yet. Create some below!
              </div>
            ) : (
              <div className="grid w-full max-w-3xl grid-cols-2 gap-4">
                {readyCoupons.slice(0, 12).map((cpn) => {
                  const rewardText =
                    cpn.discount_type === "percent"
                      ? `${cpn.discount_value / 100}% OFF`
                      : `${formatInr(cpn.discount_value)} OFF`;
                  return (
                    <UniqueStickerCard
                      key={cpn.id}
                      shopName={shopName}
                      qrValue={`${origin}/c/${cpn.token}`}
                      boardSize={boardSize}
                      rewardText={rewardText}
                      reasonText={cpn.label}
                      expiryText={new Date(cpn.expires_at).toLocaleDateString("en-IN")}
                      compact
                    />
                  );
                })}
              </div>
            )
          )}
        </div>
      </section>

      {/* Shop Automatic Offers */}
      <section className="no-print rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm">
        <h2 className="text-base font-bold text-pos-ink">Shop Offers (Automatic)</h2>
        <p className="text-xs text-pos-muted mb-3">
          Turn offers ON or OFF with one tap. Best offer is applied automatically on every bill.
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rules.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-[12px] border border-pos-border bg-pos-bg p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-pos-ink">{r.name}</p>
                <p className="text-xs text-pos-muted">
                  {r.discount_type === "percent"
                    ? `${r.discount_value / 100}% Off`
                    : r.discount_type === "flat"
                      ? `${formatInr(r.discount_value)} Off`
                      : "1 Free Juice"}
                  {r.min_bill_paise > 0 ? ` · Min ${formatInr(r.min_bill_paise)}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const updated = { ...r, is_active: !r.is_active, updated_at: new Date().toISOString() };
                  await getPosLocalDb().offer_rules.put(updated);
                  await enqueueEntitySync("offer_rule", "upsert", updated as unknown as Record<string, unknown>);
                  await refreshSyncStatus();
                  void triggerSync();
                  bumpRevision();
                }}
                className={[
                  "h-10 shrink-0 rounded-[10px] px-4 text-xs font-extrabold transition",
                  r.is_active
                    ? "bg-pos-primary text-white"
                    : "border border-pos-border bg-white text-pos-muted",
                ].join(" ")}
              >
                {r.is_active ? "ON" : "OFF"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* One-Time Gift Sticker Maker */}
      <section className="no-print grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={handleGenerateBatch}
          className="rounded-[14px] border border-pos-border bg-pos-surface p-4 space-y-3 shadow-sm"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-pos-ink">
            <TicketPlus className="h-5 w-5 text-amber-500" />
            Make One-Time Gift Stickers
          </h2>
          <label className="block text-xs font-bold">
            Reason / Occasion (shown on sticker)
            <input
              required
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="e.g. Opening Special, VIP Gift"
              className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-3 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-bold">
              Discount Type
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
                type="number"
                value={discVal}
                onChange={(e) => setDiscVal(e.target.value)}
                className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2.5 text-xs tabular-nums"
              />
            </label>
            <label className="text-xs font-bold">
              How Many
              <input
                type="number"
                min="1"
                max="100"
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
          <button
            type="submit"
            className="h-11 w-full rounded-[10px] bg-amber-500 text-xs font-extrabold text-white shadow-sm"
          >
            Create Gift Stickers
          </button>
        </form>

        <div className="lg:col-span-2 rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-pos-ink">
              Created Gift Stickers ({coupons.length})
            </h2>
            {coupons.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllCoupons((v) => !v)}
                className="text-xs font-bold text-pos-primary underline"
              >
                {showAllCoupons ? "Show recent 12" : `Show all (${coupons.length})`}
              </button>
            )}
          </div>
          {coupons.length === 0 ? (
            <p className="py-8 text-center text-xs text-pos-muted">No gift stickers created yet.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {(showAllCoupons ? coupons : coupons.slice(0, 12)).map((cpn) => {
                const eff =
                  cpn.status === "unused" && loadedAtMs > 0 && new Date(cpn.expires_at).getTime() < loadedAtMs
                    ? "expired"
                    : cpn.status;
                const rewardText =
                  cpn.discount_type === "percent"
                    ? `${cpn.discount_value / 100}% OFF`
                    : `${formatInr(cpn.discount_value)} OFF`;
                return (
                  <div
                    key={cpn.id}
                    className="flex flex-col items-center rounded-[12px] border border-dashed border-amber-300 bg-amber-50/30 p-3 text-center"
                  >
                    <div className="rounded bg-white p-1.5 border border-pos-border">
                      <QRCodeSVG value={`${origin}/c/${cpn.token}`} size={64} />
                    </div>
                    <span className="mt-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                      {rewardText}
                    </span>
                    <p className="mt-1 truncate w-full text-xs font-bold text-pos-ink">{cpn.label}</p>
                    <span
                      className={`mt-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        eff === "unused"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {eff === "unused" ? "Ready" : eff}
                    </span>
                    {eff === "unused" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await disableCouponLocal(cpn.id);
                          await refreshSyncStatus();
                          void triggerSync();
                          bumpRevision();
                        }}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-pos-danger"
                      >
                        <Ban className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
