"use client";

import { useCallback, useEffect, useState } from "react";
import { Camera, Check, Edit3, Plus, X } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { JuiceVisual } from "@/components/shared/JuiceVisual";
import { formatInr, rupeesToPaise } from "@/lib/domain/money";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import { enqueueEntitySync } from "@/lib/offline/repository";
import type { MenuItemRecord } from "@/lib/types/domain";

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 400;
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
        resolve(canvas.toDataURL("image/jpeg", 0.8));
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
  const [items, setItems] = useState<MenuItemRecord[]>([]);
  const [defaultCatId, setDefaultCatId] = useState<string>("01940000-0000-7000-8000-000000000101");

  // Add form
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("60");
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<MenuItemRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editPhoto, setEditPhoto] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [cats, mItems] = await Promise.all([db.categories.toArray(), db.menu_items.toArray()]);
    if (cats[0]) setDefaultCatId(cats[0].id);
    setItems(mItems.filter((i) => i.is_active).sort((a, b) => a.sort_order - b.sort_order));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>, target: "new" | "edit") {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await resizeImageToDataUrl(file);
    if (target === "new") setNewPhoto(dataUrl);
    else setEditPhoto(dataUrl);
  }

  async function handleAddJuice(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const db = getPosLocalDb();
      let catId = defaultCatId;
      const existingCat = await db.categories.get(catId);
      if (!existingCat) {
        catId = generateUuidV7();
        const cat = { id: catId, name: "Juices", sort_order: 1, is_active: true };
        await db.categories.put(cat);
        await enqueueEntitySync("category", "upsert", cat);
      }
      const itemId = generateUuidV7();
      const pricePaise = rupeesToPaise(Number(newPrice || 0));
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
        label: null,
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
      setNewPhoto(null);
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
    setEditPhoto(item.photo_url);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    const db = getPosLocalDb();
    const pricePaise = rupeesToPaise(Number(editPrice || 0));
    const nowIso = new Date().toISOString();
    const updatedItem: MenuItemRecord = {
      ...editing,
      name: editName.trim(),
      base_price_paise: pricePaise,
      photo_url: editPhoto,
      updated_at: nowIso,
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
    <main className="p-4 sm:p-5 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-pos-ink">Fruit Juices ({items.length})</h1>
        <p className="text-xs text-pos-muted">
          Add juices with photos, change prices, or mark items out of stock.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        {/* Add New Juice Card */}
        <form
          onSubmit={handleAddJuice}
          className="h-fit space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 shadow-sm"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-pos-ink">
            <Plus className="h-5 w-5 text-pos-primary" />
            Add New Juice
          </h2>

          {/* Photo Picker */}
          <div className="relative">
            <label className="flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[12px] border-2 border-dashed border-pos-border bg-pos-bg p-3 text-center transition hover:border-pos-primary">
              {newPhoto ? (
                <div className="relative h-32 w-full overflow-hidden rounded-[10px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={newPhoto} alt="Preview" className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5 py-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-pos-primary/10 text-pos-primary">
                    <Camera className="h-6 w-6" />
                  </div>
                  <span className="text-xs font-bold text-pos-ink">Tap to Add Juice Photo</span>
                  <span className="text-[11px] text-pos-muted">Optional — uses fruit art if empty</span>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoPick(e, "new")}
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
              className="mt-1 h-12 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-medium"
            />
          </label>

          <label className="block text-xs font-bold text-pos-ink">
            Price (₹)
            <input
              required
              type="number"
              min="1"
              step="1"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              className="mt-1 h-12 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
            />
          </label>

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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 content-start">
          {items.map((item) => (
            <div
              key={item.id}
              className={[
                "flex flex-col overflow-hidden rounded-[14px] border bg-pos-surface shadow-sm transition",
                item.is_sold_out ? "border-pos-danger/40 opacity-75" : "border-pos-border",
              ].join(" ")}
            >
              <JuiceVisual
                name={item.name}
                photoUrl={item.photo_url}
                className="h-28 w-full"
                iconSize="h-16 w-16"
              />
              <div className="flex flex-1 flex-col justify-between p-3">
                <div>
                  <p className="text-sm font-bold leading-snug text-pos-ink line-clamp-2">{item.name}</p>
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
                    onClick={() => toggleSoldOut(item)}
                    className={[
                      "flex h-10 items-center justify-center rounded-[8px] text-xs font-bold",
                      item.is_sold_out
                        ? "bg-pos-danger-bg text-pos-danger border border-pos-danger/30"
                        : "bg-pos-primary/10 text-pos-primary border border-pos-primary/30",
                    ].join(" ")}
                  >
                    {item.is_sold_out ? "Sold Out" : "Available"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Juice Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-sm space-y-3 rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-2xl"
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

            <div className="relative">
              <label className="flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[12px] border-2 border-dashed border-pos-border bg-pos-bg p-3 text-center hover:border-pos-primary">
                {editPhoto ? (
                  <div className="h-32 w-full overflow-hidden rounded-[10px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={editPhoto} alt={editName} className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1 py-3">
                    <Camera className="h-7 w-7 text-pos-primary" />
                    <span className="text-xs font-bold text-pos-ink">Tap to Change Photo</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoPick(e, "edit")}
                  className="sr-only"
                />
              </label>
              {editPhoto && (
                <button
                  type="button"
                  onClick={() => setEditPhoto(null)}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-pos-ink/80 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <label className="block text-xs font-bold">
              Juice Name
              <input
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-medium"
              />
            </label>

            <label className="block text-xs font-bold">
              Price (₹)
              <input
                required
                type="number"
                min="1"
                step="1"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>

            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-pos-primary text-sm font-extrabold text-white"
            >
              <Check className="h-4 w-4" />
              Save Changes
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
