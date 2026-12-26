"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, Check, Edit3, Plus, Trash2, X } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { JuiceVisual } from "@/components/shared/JuiceVisual";
import { formatInr, rupeesToPaise } from "@/lib/domain/money";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import { enqueueEntitySync } from "@/lib/offline/repository";
import type {
  CategoryRecord,
  ItemLabel,
  MenuItemRecord,
  RecipeRecord,
  StockItemRecord,
} from "@/lib/types/domain";

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 360;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.onerror = () => reject(new Error("Could not load image"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export default function AdminMenuPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [items, setItems] = useState<MenuItemRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [filterCatId, setFilterCatId] = useState<string>("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add form
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("60");
  const [newCatId, setNewCatId] = useState("");
  const [newLabel, setNewLabel] = useState<"" | "bestseller" | "new">("");
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // New category inline
  const [addingCat, setAddingCat] = useState(false);
  const [catNameInput, setCatNameInput] = useState("");

  // Edit modal
  const [editing, setEditing] = useState<MenuItemRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCatId, setEditCatId] = useState("");
  const [editLabel, setEditLabel] = useState<"" | "bestseller" | "new">("");
  const [editDesc, setEditDesc] = useState("");
  const [editPhoto, setEditPhoto] = useState<string | null>(null);
  const [editTaxPct, setEditTaxPct] = useState("5");
  const [editHsn, setEditHsn] = useState("2009");
  const [recipeStockId, setRecipeStockId] = useState("");
  const [recipeQty, setRecipeQty] = useState("");

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [cats, mItems, stk, rec] = await Promise.all([
      db.categories.toArray(),
      db.menu_items.toArray(),
      db.stock_items.toArray(),
      db.recipes.toArray(),
    ]);
    const activeCats = cats.filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);
    setCategories(activeCats);
    setNewCatId((prev) => prev || activeCats[0]?.id || "");
    setItems(mItems.filter((i) => i.is_active).sort((a, b) => a.sort_order - b.sort_order));
    setStockItems(stk.filter((s) => s.is_active).sort((a, b) => a.name.localeCompare(b.name)));
    setRecipes(rec);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const visibleItems = useMemo(
    () => (filterCatId === "all" ? items : items.filter((i) => i.category_id === filterCatId)),
    [items, filterCatId]
  );

  const editItemRecipes = useMemo(
    () => (editing ? recipes.filter((r) => r.menu_item_id === editing.id && r.addon_id === null) : []),
    [editing, recipes]
  );

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>, target: "new" | "edit") {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      if (target === "new") setNewPhoto(dataUrl);
      else setEditPhoto(dataUrl);
    } catch {
      setErrorMsg("Could not read that image. Try a JPG or PNG.");
    }
  }

  async function handleAddCategory() {
    const clean = catNameInput.trim();
    if (!clean) return;
    const cat: CategoryRecord = {
      id: generateUuidV7(),
      name: clean,
      sort_order: categories.length + 1,
      is_active: true,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().categories.put(cat);
    await enqueueEntitySync("category", "upsert", cat as unknown as Record<string, unknown>);
    setNewCatId(cat.id);
    setCatNameInput("");
    setAddingCat(false);
    setNotice(`Category "${clean}" added.`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleAddJuice(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    const priceNum = Number(newPrice);
    if (!newName.trim()) {
      setErrorMsg("Enter a juice name.");
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setErrorMsg("Enter a valid price above ₹0.");
      return;
    }
    setSaving(true);
    try {
      const db = getPosLocalDb();
      let catId = newCatId || categories[0]?.id || "";
      if (!catId) {
        catId = generateUuidV7();
        const cat = { id: catId, name: "Fresh Juices", sort_order: 1, is_active: true, updated_at: new Date().toISOString() };
        await db.categories.put(cat);
        await enqueueEntitySync("category", "upsert", cat);
      }
      const itemId = generateUuidV7();
      const pricePaise = rupeesToPaise(priceNum);
      const nowIso = new Date().toISOString();
      const newItem: MenuItemRecord = {
        id: itemId,
        category_id: catId,
        name: newName.trim(),
        description: null,
        photo_url: newPhoto,
        base_price_paise: pricePaise,
        hsn_sac_code: "2009",
        tax_rate_bps: 500,
        label: (newLabel || null) as ItemLabel,
        is_sold_out: false,
        is_active: true,
        sort_order: items.length + 1,
        updated_at: nowIso,
      };
      const newSize = {
        id: generateUuidV7(),
        menu_item_id: itemId,
        name: "Regular",
        price_paise: pricePaise,
        is_default: true,
        sort_order: 1,
        is_active: true,
      };
      await db.menu_items.put(newItem);
      await db.item_sizes.put(newSize);
      await enqueueEntitySync("menu_item", "upsert", newItem as unknown as Record<string, unknown>);
      await enqueueEntitySync("item_size", "upsert", newSize);
      setNewName("");
      setNewPrice("60");
      setNewLabel("");
      setNewPhoto(null);
      setNotice(`Added "${newItem.name}" to your menu.`);
      await refreshSyncStatus();
      void triggerSync();
      bumpRevision();
    } finally {
      setSaving(false);
    }
  }

  function openEdit(item: MenuItemRecord) {
    setEditing(item);
    setEditName(item.name);
    setEditPrice(String(item.base_price_paise / 100));
    setEditCatId(item.category_id);
    setEditLabel(item.label === "bestseller" || item.label === "new" ? item.label : "");
    setEditDesc(item.description ?? "");
    setEditPhoto(item.photo_url);
    setEditTaxPct(String(item.tax_rate_bps / 100));
    setEditHsn(item.hsn_sac_code ?? "2009");
    setRecipeStockId(stockItems[0]?.id ?? "");
    setRecipeQty("");
    setErrorMsg(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    const priceNum = Number(editPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setErrorMsg("Price must be greater than ₹0.");
      return;
    }
    const db = getPosLocalDb();
    const pricePaise = rupeesToPaise(priceNum);
    const updatedItem: MenuItemRecord = {
      ...editing,
      name: editName.trim(),
      category_id: editCatId || editing.category_id,
      description: editDesc.trim() || null,
      base_price_paise: pricePaise,
      photo_url: editPhoto,
      tax_rate_bps: Math.max(0, Math.round(Number(editTaxPct || 0) * 100)),
      hsn_sac_code: editHsn.trim() || null,
      label: editing.is_sold_out ? "sold_out" : ((editLabel || null) as ItemLabel),
      updated_at: new Date().toISOString(),
    };
    await db.menu_items.put(updatedItem);
    await enqueueEntitySync("menu_item", "upsert", updatedItem as unknown as Record<string, unknown>);
    const defSize = await db.item_sizes.where("menu_item_id").equals(editing.id).first();
    if (defSize) {
      const updatedSize = { ...defSize, price_paise: pricePaise };
      await db.item_sizes.put(updatedSize);
      await enqueueEntitySync("item_size", "upsert", updatedSize as unknown as Record<string, unknown>);
    }
    setEditing(null);
    setNotice(`Saved "${updatedItem.name}".`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleArchiveItem(item: MenuItemRecord) {
    if (!window.confirm(`Remove "${item.name}" from your menu? Past bills keep this item safely.`)) {
      return;
    }
    const updated: MenuItemRecord = {
      ...item,
      is_active: false,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().menu_items.put(updated);
    await enqueueEntitySync("menu_item", "upsert", updated as unknown as Record<string, unknown>);
    setEditing(null);
    setNotice(`Removed "${item.name}" from the active menu.`);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleAddRecipeRow() {
    if (!editing || !recipeStockId) return;
    const qtyNum = Number(recipeQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) return;
    const db = getPosLocalDb();
    const defSize = await db.item_sizes.where("menu_item_id").equals(editing.id).first();
    const row: RecipeRecord = {
      id: generateUuidV7(),
      menu_item_id: editing.id,
      size_id: defSize?.id ?? null,
      addon_id: null,
      stock_item_id: recipeStockId,
      qty_delta: qtyNum,
    };
    await db.recipes.put(row);
    await enqueueEntitySync("recipe", "upsert", row as unknown as Record<string, unknown>);
    setRecipeQty("");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleDeleteRecipeRow(id: string) {
    await getPosLocalDb().recipes.delete(id);
    await enqueueEntitySync("recipe", "delete", { id });
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function toggleSoldOut(item: MenuItemRecord) {
    const updated: MenuItemRecord = {
      ...item,
      is_sold_out: !item.is_sold_out,
      label: !item.is_sold_out ? "sold_out" : item.label === "sold_out" ? null : item.label,
      updated_at: new Date().toISOString(),
    };
    await getPosLocalDb().menu_items.put(updated);
    await enqueueEntitySync("menu_item", "upsert", updated as unknown as Record<string, unknown>);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  return (
    <main className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">Fruit Juices ({items.length})</h1>
          <p className="text-xs text-pos-muted">
            Add, edit, mark sold out, or remove items. Changes sync straight to the customer menu.
          </p>
        </div>
      </div>

      {notice && (
        <p className="rounded-[10px] bg-pos-primary/10 px-3.5 py-2 text-xs font-bold text-pos-primary">
          {notice}
        </p>
      )}
      {errorMsg && (
        <p className="rounded-[10px] bg-pos-danger-bg px-3.5 py-2 text-xs font-bold text-pos-danger">
          {errorMsg}
        </p>
      )}

      {/* Category Filter Strip */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterCatId("all")}
            className={`h-9 rounded-full px-3.5 text-xs font-bold transition ${
              filterCatId === "all"
                ? "bg-pos-primary text-white"
                : "border border-pos-border bg-pos-surface text-pos-ink"
            }`}
          >
            All ({items.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilterCatId(c.id)}
              className={`h-9 rounded-full px-3.5 text-xs font-bold transition ${
                filterCatId === c.id
                  ? "bg-pos-primary text-white"
                  : "border border-pos-border bg-pos-surface text-pos-ink"
              }`}
            >
              {c.name} ({items.filter((i) => i.category_id === c.id).length})
            </button>
          ))}
          {addingCat ? (
            <div className="flex items-center gap-1">
              <input
                value={catNameInput}
                onChange={(e) => setCatNameInput(e.target.value)}
                placeholder="Category name"
                className="h-9 rounded-full border border-pos-border bg-pos-surface px-3 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleAddCategory()}
                className="h-9 rounded-full bg-pos-ink px-3 text-xs font-bold text-white"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setAddingCat(false)}
                className="h-9 w-9 rounded-full border border-pos-border flex items-center justify-center"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingCat(true)}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-pos-primary/50 px-3 text-xs font-bold text-pos-primary"
            >
              <Plus className="h-3.5 w-3.5" /> Category
            </button>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[310px_1fr]">
        {/* Add New Juice Card */}
        <form
          onSubmit={handleAddJuice}
          className="h-fit space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-pos-ink">
            <Plus className="h-5 w-5 text-pos-primary" />
            Add New Juice
          </h2>

          <div className="relative">
            <label className="flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[12px] border-2 border-dashed border-pos-border bg-pos-bg p-3 text-center transition hover:border-pos-primary">
              {newPhoto ? (
                <div className="relative h-28 w-full overflow-hidden rounded-[10px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={newPhoto} alt="Preview" className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 py-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-pos-primary/10 text-pos-primary">
                    <Camera className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-pos-ink">Tap to Add Photo</span>
                  <span className="text-[11px] text-pos-muted">Optional</span>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoPick(e, "new")}
                className="sr-only"
              />
            </label>
            {newPhoto && (
              <button
                type="button"
                onClick={() => setNewPhoto(null)}
                aria-label="Remove photo"
                className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-pos-ink/80 text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <label className="block text-xs font-bold text-pos-ink">
            Juice Name
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Pomegranate Juice"
              className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-medium"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-bold text-pos-ink">
              Price (₹)
              <input
                required
                type="number"
                min="1"
                step="1"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>
            <label className="block text-xs font-bold text-pos-ink">
              Tag
              <select
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value as "" | "bestseller" | "new")}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2 text-xs font-semibold"
              >
                <option value="">None</option>
                <option value="bestseller">Bestseller</option>
                <option value="new">New</option>
              </select>
            </label>
          </div>

          {categories.length > 0 && (
            <label className="block text-xs font-bold text-pos-ink">
              Category
              <select
                value={newCatId}
                onChange={(e) => setNewCatId(e.target.value)}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2 text-xs font-semibold"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-pos-primary text-sm font-extrabold text-white shadow-sm hover:bg-pos-primary-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {saving ? "Adding..." : "Add Juice"}
          </button>
        </form>

        {/* Visual Juice Cards Grid */}
        {visibleItems.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-[14px] border border-dashed border-pos-border bg-pos-surface text-xs text-pos-muted">
            No juices in this category yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 content-start">
            {visibleItems.map((item) => {
              const cat = categories.find((c) => c.id === item.category_id);
              return (
                <div
                  key={item.id}
                  className={[
                    "relative flex flex-col overflow-hidden rounded-[14px] border bg-pos-surface shadow-sm transition",
                    item.is_sold_out ? "border-pos-danger/40 opacity-75" : "border-pos-border",
                  ].join(" ")}
                >
                  {item.label && item.label !== "sold_out" && (
                    <span
                      className={`absolute top-2 left-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-extrabold capitalize shadow-sm ${
                        item.label === "bestseller"
                          ? "bg-amber-400 text-amber-950"
                          : "bg-lime-500 text-white"
                      }`}
                    >
                      {item.label}
                    </span>
                  )}
                  <JuiceVisual
                    name={item.name}
                    photoUrl={item.photo_url}
                    className="h-28 w-full"
                    iconSize="h-16 w-16"
                  />
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-pos-muted">
                        {cat?.name ?? "Juice"}
                      </p>
                      <p className="text-sm font-bold leading-snug text-pos-ink line-clamp-2">
                        {item.name}
                      </p>
                      <p className="mt-1 text-lg font-extrabold text-pos-primary tabular-nums">
                        {formatInr(item.base_price_paise)}
                      </p>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="flex h-10 items-center justify-center gap-1 rounded-[8px] border border-pos-border bg-pos-bg text-xs font-bold text-pos-ink"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleSoldOut(item)}
                        className={[
                          "flex h-10 items-center justify-center rounded-[8px] text-xs font-bold",
                          item.is_sold_out
                            ? "border border-pos-danger/30 bg-pos-danger-bg text-pos-danger"
                            : "border border-pos-primary/30 bg-pos-primary/10 text-pos-primary",
                        ].join(" ")}
                      >
                        {item.is_sold_out ? "Sold Out" : "Available"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Juice Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-pos-ink/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEdit}
            className="my-auto w-full max-w-md space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-pos-border pb-2.5">
              <h2 className="text-base font-bold text-pos-ink">Edit Juice</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-pos-border"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-3">
              <label className="relative flex h-24 cursor-pointer items-center justify-center overflow-hidden rounded-[12px] border-2 border-dashed border-pos-border bg-pos-bg hover:border-pos-primary">
                {editPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={editPhoto} alt={editName} className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-6 w-6 text-pos-primary" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoPick(e, "edit")}
                  className="sr-only"
                />
              </label>
              <div className="space-y-2">
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Juice name"
                  className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-bold"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="Price ₹"
                    className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-bold tabular-nums"
                  />
                  <select
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value as "" | "bestseller" | "new")}
                    className="h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-2 text-xs font-semibold"
                  >
                    <option value="">No tag</option>
                    <option value="bestseller">Bestseller</option>
                    <option value="new">New</option>
                  </select>
                </div>
              </div>
            </div>

            {categories.length > 0 && (
              <label className="block text-xs font-bold">
                Category
                <select
                  value={editCatId}
                  onChange={(e) => setEditCatId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-pos-bg px-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <details className="rounded-[10px] border border-pos-border bg-pos-bg p-3 text-xs">
              <summary className="cursor-pointer font-bold text-pos-ink">
                More details &amp; ingredients ({editItemRecipes.length})
              </summary>
              <div className="mt-3 space-y-2.5">
                <input
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Short description for customer menu"
                  className="h-10 w-full rounded-[8px] border border-pos-border bg-white px-2.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="font-bold">
                    GST %
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={editTaxPct}
                      onChange={(e) => setEditTaxPct(e.target.value)}
                      className="mt-1 h-9 w-full rounded-[8px] border border-pos-border bg-white px-2 tabular-nums"
                    />
                  </label>
                  <label className="font-bold">
                    HSN Code
                    <input
                      value={editHsn}
                      onChange={(e) => setEditHsn(e.target.value)}
                      className="mt-1 h-9 w-full rounded-[8px] border border-pos-border bg-white px-2"
                    />
                  </label>
                </div>

                {/* Recipe list */}
                <div className="border-t border-pos-border pt-2">
                  <p className="font-bold text-pos-ink mb-1.5">Stock used per 1 glass</p>
                  {editItemRecipes.length > 0 && (
                    <ul className="mb-2 space-y-1">
                      {editItemRecipes.map((r) => {
                        const stk = stockItems.find((s) => s.id === r.stock_item_id);
                        return (
                          <li
                            key={r.id}
                            className="flex items-center justify-between rounded bg-white px-2.5 py-1.5"
                          >
                            <span>
                              {stk?.name ?? "Item"} · <strong>{r.qty_delta} {stk?.base_unit ?? ""}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteRecipeRow(r.id)}
                              className="text-pos-danger"
                              aria-label="Remove ingredient"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="flex gap-1.5">
                    <select
                      value={recipeStockId}
                      onChange={(e) => setRecipeStockId(e.target.value)}
                      className="h-9 flex-1 rounded-[8px] border border-pos-border bg-white px-2 text-xs"
                    >
                      {stockItems.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.base_unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={recipeQty}
                      onChange={(e) => setRecipeQty(e.target.value)}
                      placeholder="Qty"
                      className="h-9 w-20 rounded-[8px] border border-pos-border bg-white px-2 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddRecipeRow()}
                      className="h-9 rounded-[8px] bg-pos-ink px-2.5 text-xs font-bold text-white"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </details>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleArchiveItem(editing)}
                className="inline-flex h-12 items-center justify-center gap-1 rounded-[10px] border border-pos-danger/40 bg-pos-danger-bg px-3 text-xs font-bold text-pos-danger"
              >
                <Trash2 className="h-4 w-4" />
                Remove
              </button>
              <button
                type="submit"
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-[10px] bg-pos-primary text-sm font-extrabold text-white"
              >
                <Check className="h-4 w-4" />
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
