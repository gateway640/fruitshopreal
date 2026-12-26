"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Minus,
  PackagePlus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { rupeesToPaise } from "@/lib/domain/money";
import { getIstDateString } from "@/lib/domain/numbering";
import {
  computeLowStockInsight,
  formatStockQty,
  toBaseUnitQty,
} from "@/lib/domain/stock";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import {
  enqueueEntitySync,
  recordDailyCorrectionAtomic,
  recordPurchaseAtomic,
} from "@/lib/offline/repository";
import type { StockItemRecord, StockMovementRecord } from "@/lib/types/domain";

export default function AdminStockPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [items, setItems] = useState<StockItemRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [daysCover, setDaysCover] = useState(2);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedAtMs, setLoadedAtMs] = useState(0);

  // Quick Buy Modal
  const [buyItem, setBuyItem] = useState<StockItemRecord | null>(null);
  const [buyQty, setBuyQty] = useState("5");
  const [buyCost, setBuyCost] = useState("500");

  // Spoiled / Actual Count Modal
  const [useItem, setUseItem] = useState<StockItemRecord | null>(null);
  const [adjustMode, setAdjustMode] = useState<"spoiled" | "actual">("spoiled");
  const [useQty, setUseQty] = useState("1");
  const [actualCountQty, setActualCountQty] = useState("");
  const [useReason, setUseReason] = useState("");

  // Add / Edit Stock Item Modal
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState<"kg" | "l" | "piece">("kg");
  const [newQty, setNewQty] = useState("10");
  const [newLow, setNewLow] = useState("3");
  const [editItem, setEditItem] = useState<StockItemRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editLow, setEditLow] = useState("");

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, it, mov] = await Promise.all([
      db.shop_settings.get(1),
      db.stock_items.toArray(),
      db.stock_movements.orderBy("created_at").reverse().toArray(),
    ]);
    if (s?.low_stock_days_cover) setDaysCover(Number(s.low_stock_days_cover));
    setItems(it.filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name)));
    setMovements(mov.slice(0, 120));
    setLoadedAtMs(Date.now());
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const insightsById = useMemo(() => {
    const weekAgo = loadedAtMs > 0 ? loadedAtMs - 7 * 86400000 : 0;
    const map = new Map<string, ReturnType<typeof computeLowStockInsight>>();
    for (const item of items) {
      const recentUsed = movements
        .filter(
          (m) =>
            m.stock_item_id === item.id &&
            m.movement_type === "sale" &&
            (weekAgo === 0 || new Date(m.created_at).getTime() >= weekAgo)
        )
        .reduce((s, m) => s + Math.abs(m.qty_delta), 0);
      map.set(
        item.id,
        computeLowStockInsight({
          currentQtyBase: item.current_qty,
          lowStockQtyBase: item.low_stock_qty,
          recentDailyUsageBase: recentUsed / 7,
          targetDaysCover: daysCover,
        })
      );
    }
    return map;
  }, [items, movements, loadedAtMs, daysCover]);

  const lowItems = useMemo(
    () => items.filter((i) => insightsById.get(i.id)?.isLow),
    [items, insightsById]
  );

  async function handleSaveBuy(e: React.FormEvent) {
    e.preventDefault();
    if (!buyItem) return;
    setErrorMsg(null);
    const qtyNum = Number(buyQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setErrorMsg("Quantity must be greater than 0.");
      return;
    }
    await recordPurchaseAtomic({
      stockItemId: buyItem.id,
      supplierId: null,
      receiptRef: null,
      qtyBaseUnit: toBaseUnitQty(qtyNum, buyItem.display_unit),
      totalCostPaise: rupeesToPaise(Math.max(0, Number(buyCost || 0))),
      purchaseDate: getIstDateString(),
      notes: "Added from Stock",
    });
    setNotice(`Added +${buyQty} ${buyItem.display_unit} of ${buyItem.name}!`);
    setBuyItem(null);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleSaveUsed(e: React.FormEvent) {
    e.preventDefault();
    if (!useItem) return;
    setErrorMsg(null);
    const spoiledBase = toBaseUnitQty(Math.max(0, Number(useQty || 0)), useItem.display_unit);
    const actualBase =
      adjustMode === "actual"
        ? toBaseUnitQty(Math.max(0, Number(actualCountQty || 0)), useItem.display_unit)
        : Math.max(0, useItem.current_qty - spoiledBase);

    const corr = await recordDailyCorrectionAtomic({
      stockItemId: useItem.id,
      actualQtyBase: actualBase,
      spoiledQtyBase: spoiledBase,
      reason: useReason.trim() || (adjustMode === "actual" ? "Daily count correction" : "Spoiled / damaged"),
      businessDate: getIstDateString(),
    });
    setNotice(
      adjustMode === "actual"
        ? `Updated ${useItem.name}. Spoiled: ${formatStockQty(Math.abs(corr.wastageDelta), useItem.display_unit)} · Difference: ${formatStockQty(corr.adjustmentDelta, useItem.display_unit)}`
        : `Removed ${useQty} ${useItem.display_unit} from ${useItem.name}.`
    );
    setUseItem(null);
    setUseReason("");
    setActualCountQty("");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleAddNewItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const baseUnit = newUnit === "kg" ? "g" : newUnit === "l" ? "ml" : "piece";
    const newItem: StockItemRecord = {
      id: generateUuidV7(),
      name: newName.trim(),
      base_unit: baseUnit,
      display_unit: newUnit,
      current_qty: toBaseUnitQty(Math.max(0, Number(newQty || 0)), newUnit),
      low_stock_qty: toBaseUnitQty(Math.max(0, Number(newLow || 0)), newUnit),
      avg_cost_paise_per_unit: 0,
      is_active: true,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().stock_items.put(newItem);
    await enqueueEntitySync("stock_item", "upsert", newItem as unknown as Record<string, unknown>);
    setNotice(`Added "${newItem.name}" to Stock!`);
    setNewName("");
    setShowAdd(false);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem || !editName.trim()) return;
    const updated: StockItemRecord = {
      ...editItem,
      name: editName.trim(),
      low_stock_qty: toBaseUnitQty(Math.max(0, Number(editLow || 0)), editItem.display_unit),
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().stock_items.put(updated);
    await enqueueEntitySync("stock_item", "upsert", updated as unknown as Record<string, unknown>);
    setEditItem(null);
    setNotice(`Updated "${updated.name}".`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleArchiveItem(item: StockItemRecord) {
    if (!window.confirm(`Remove "${item.name}" from stock tracking?`)) return;
    const updated: StockItemRecord = {
      ...item,
      is_active: false,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().stock_items.put(updated);
    await enqueueEntitySync("stock_item", "upsert", updated as unknown as Record<string, unknown>);
    setEditItem(null);
    setNotice(`Removed "${item.name}".`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  return (
    <main className="p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">Fruit &amp; Stock</h1>
          <p className="text-xs text-pos-muted">
            Tap <strong>+ Bought</strong> when fruit arrives, or <strong>Adjust</strong> to enter spoilage / actual count.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-pos-primary px-4 text-xs font-extrabold text-white shadow-sm"
        >
          <PackagePlus className="h-4 w-4" />
          Add New Item
        </button>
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

      {/* Suggested Shopping List */}
      {lowItems.length > 0 && (
        <section className="rounded-[14px] border-2 border-amber-300 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-extrabold text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Shopping List — Buy Soon ({lowItems.length})
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {lowItems.map((i) => {
              const insight = insightsById.get(i.id);
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => {
                    setBuyItem(i);
                    setBuyQty(i.display_unit === "piece" ? "50" : "5");
                    setBuyCost("500");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:border-pos-primary"
                >
                  <span>{i.name}:</span>
                  <span className="text-pos-danger">{formatStockQty(i.current_qty, i.display_unit)}</span>
                  {insight?.daysLeft != null && (
                    <span className="text-[10px] text-amber-700">({insight.daysLeft}d left)</span>
                  )}
                  <span className="rounded-full bg-pos-primary px-2 py-0.5 text-[10px] text-white">
                    + Buy
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Visual Stock Cards Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => {
          const isEmpty = item.current_qty <= 0;
          const insight = insightsById.get(item.id);
          const isLow = !isEmpty && Boolean(insight?.isLow);
          const targetFull = Math.max(item.low_stock_qty * 3, item.current_qty, 1);
          const pct = Math.max(4, Math.min(100, Math.round((item.current_qty / targetFull) * 100)));

          return (
            <div
              key={item.id}
              className={[
                "flex flex-col justify-between rounded-[14px] border bg-pos-surface p-4 shadow-sm",
                isEmpty
                  ? "border-rose-300 bg-rose-50/40"
                  : isLow
                    ? "border-amber-300 bg-amber-50/30"
                    : "border-pos-border",
              ].join(" ")}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-extrabold text-pos-ink">{item.name}</h2>
                    <p className="text-[10px] font-semibold text-pos-muted">
                      Alert below {formatStockQty(item.low_stock_qty, item.display_unit)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        isEmpty
                          ? "bg-rose-100 text-rose-800"
                          : isLow
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {isEmpty ? "Empty" : isLow ? "Low" : <><CheckCircle2 className="h-3 w-3" /> Good</>}
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => {
                        setEditItem(item);
                        setEditName(item.name);
                        const lowDisp =
                          item.display_unit === "kg" || item.display_unit === "l"
                            ? item.low_stock_qty / 1000
                            : item.low_stock_qty;
                        setEditLow(String(lowDisp));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded border border-pos-border bg-pos-bg text-pos-muted hover:text-pos-ink"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="mt-2 text-2xl font-extrabold text-pos-ink tabular-nums">
                  {formatStockQty(item.current_qty, item.display_unit)}
                </p>

                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-pos-bg">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isEmpty ? "bg-rose-500" : isLow ? "bg-amber-400" : "bg-emerald-500"
                    }`}
                    style={{ width: `${isEmpty ? 4 : pct}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBuyItem(item);
                    setBuyQty(item.display_unit === "piece" ? "50" : "5");
                    setBuyCost("500");
                  }}
                  className="flex h-11 items-center justify-center gap-1 rounded-[10px] bg-pos-primary text-xs font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Bought
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUseItem(item);
                    setAdjustMode("spoiled");
                    setUseQty(item.display_unit === "piece" ? "10" : "0.5");
                    setActualCountQty(
                      String(
                        item.display_unit === "kg" || item.display_unit === "l"
                          ? Number((item.current_qty / 1000).toFixed(2))
                          : item.current_qty
                      )
                    );
                    setUseReason("");
                  }}
                  className="flex h-11 items-center justify-center gap-1 rounded-[10px] border border-pos-border bg-pos-bg text-xs font-bold text-pos-ink"
                >
                  <Minus className="h-4 w-4" />
                  Adjust
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Stock Ledger */}
      <section className="rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm">
        <h2 className="mb-2 text-sm font-bold text-pos-ink">Recent Stock Updates</h2>
        {movements.length === 0 ? (
          <p className="py-4 text-center text-xs text-pos-muted">No updates yet.</p>
        ) : (
          <ul className="divide-y divide-pos-border text-xs">
            {movements.slice(0, 12).map((m) => {
              const item = items.find((i) => i.id === m.stock_item_id);
              const label =
                m.movement_type === "purchase"
                  ? "Bought"
                  : m.movement_type === "wastage"
                    ? "Spoiled"
                    : m.movement_type === "sale"
                      ? "Sold"
                      : m.movement_type === "cancellation_reversal"
                        ? "Restored"
                        : "Count diff";
              return (
                <li key={m.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <span className="font-bold text-pos-ink">{item?.name ?? "Item"}</span>
                    <span className="ml-2 rounded bg-pos-bg px-2 py-0.5 text-[10px] font-bold text-pos-muted">
                      {label}
                    </span>
                  </div>
                  <span
                    className={`font-extrabold tabular-nums ${
                      m.qty_delta < 0 ? "text-pos-danger" : "text-pos-primary"
                    }`}
                  >
                    {m.qty_delta > 0 ? "+" : ""}
                    {item ? formatStockQty(m.qty_delta, item.display_unit) : m.qty_delta}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Quick Buy Modal */}
      {buyItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveBuy} className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-extrabold text-pos-ink">Bought {buyItem.name}</h2>
              <button type="button" onClick={() => setBuyItem(null)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-pos-border">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(buyItem.display_unit === "piece" ? [25, 50, 100] : [2, 5, 10]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setBuyQty(String(n))}
                  className={`h-11 rounded-[10px] border text-sm font-extrabold ${
                    buyQty === String(n) ? "border-pos-primary bg-pos-primary/10 text-pos-primary" : "border-pos-border bg-pos-bg"
                  }`}
                >
                  +{n} {buyItem.display_unit}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">
                Quantity ({buyItem.display_unit})
                <input required type="number" min="0.1" step="0.1" value={buyQty} onChange={(e) => setBuyQty(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums" />
              </label>
              <label className="text-xs font-bold">
                Paid ₹ (Optional)
                <input type="number" min="0" step="1" value={buyCost} onChange={(e) => setBuyCost(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums" />
              </label>
            </div>
            <button type="submit" className="h-12 w-full rounded-[10px] bg-pos-primary text-sm font-extrabold text-white">
              Add to Stock
            </button>
          </form>
        </div>
      )}

      {/* Adjust: Spoiled OR Actual Count (Story 7) */}
      {useItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveUsed} className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-extrabold text-pos-ink">Adjust: {useItem.name}</h2>
              <button type="button" onClick={() => setUseItem(null)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-pos-border">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-[10px] bg-pos-bg p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAdjustMode("spoiled")}
                className={`h-9 rounded-[8px] ${adjustMode === "spoiled" ? "bg-white text-pos-danger shadow-sm" : "text-pos-muted"}`}
              >
                Spoiled / Waste
              </button>
              <button
                type="button"
                onClick={() => setAdjustMode("actual")}
                className={`h-9 rounded-[8px] ${adjustMode === "actual" ? "bg-white text-pos-ink shadow-sm" : "text-pos-muted"}`}
              >
                Daily Count
              </button>
            </div>

            {adjustMode === "actual" && (
              <label className="block text-xs font-bold">
                Actual Remaining ({useItem.display_unit}) · System:{" "}
                {formatStockQty(useItem.current_qty, useItem.display_unit)}
                <input
                  required
                  type="number"
                  min="0"
                  step="0.1"
                  value={actualCountQty}
                  onChange={(e) => setActualCountQty(e.target.value)}
                  className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
                />
              </label>
            )}

            <label className="block text-xs font-bold">
              Spoiled / Wasted ({useItem.display_unit})
              <input
                type="number"
                min="0"
                step="0.1"
                value={useQty}
                onChange={(e) => setUseQty(e.target.value)}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>

            <input
              value={useReason}
              onChange={(e) => setUseReason(e.target.value)}
              placeholder="Reason (optional, e.g. Overripe)"
              className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs"
            />

            <button type="submit" className="h-12 w-full rounded-[10px] bg-pos-ink text-sm font-extrabold text-white">
              Save Adjustment
            </button>
          </form>
        </div>
      )}

      {/* Add New Item Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleAddNewItem} className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-extrabold text-pos-ink">Add New Stock Item</h2>
              <button type="button" onClick={() => setShowAdd(false)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-pos-border">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block text-xs font-bold">
              Item Name
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Pineapple" className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm" />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs font-bold">
                Unit
                <select value={newUnit} onChange={(e) => setNewUnit(e.target.value as "kg" | "l" | "piece")} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2 text-xs font-bold">
                  <option value="kg">kg</option>
                  <option value="l">Litre</option>
                  <option value="piece">Pieces</option>
                </select>
              </label>
              <label className="text-xs font-bold">
                In Shop Now
                <input required type="number" min="0" step="0.5" value={newQty} onChange={(e) => setNewQty(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2.5 text-sm font-bold tabular-nums" />
              </label>
              <label className="text-xs font-bold">
                Low Alert
                <input required type="number" min="0" step="0.5" value={newLow} onChange={(e) => setNewLow(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2.5 text-sm font-bold tabular-nums" />
              </label>
            </div>
            <button type="submit" className="h-12 w-full rounded-[10px] bg-pos-primary text-sm font-extrabold text-white">
              Add Item
            </button>
          </form>
        </div>
      )}

      {/* Edit / Archive Stock Item Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-extrabold text-pos-ink">Edit Stock Item</h2>
              <button type="button" onClick={() => setEditItem(null)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-pos-border">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block text-xs font-bold">
              Name
              <input required value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm" />
            </label>
            <label className="block text-xs font-bold">
              Low Stock Alert ({editItem.display_unit})
              <input required type="number" min="0" step="0.5" value={editLow} onChange={(e) => setEditLow(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-bold tabular-nums" />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleArchiveItem(editItem)}
                className="inline-flex h-11 items-center gap-1 rounded-[10px] border border-pos-danger/40 bg-pos-danger-bg px-3 text-xs font-bold text-pos-danger"
              >
                <Trash2 className="h-4 w-4" /> Remove
              </button>
              <button type="submit" className="h-11 flex-1 rounded-[10px] bg-pos-primary text-xs font-extrabold text-white">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
