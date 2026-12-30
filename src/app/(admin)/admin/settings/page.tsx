"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Cloud, Download, Lock, LogIn, LogOut, RefreshCw, Star, Store } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { rupeesToPaise } from "@/lib/domain/money";
import { hashAdminPinOffline } from "@/lib/offline/crypto-local";
import { getPosLocalDb } from "@/lib/offline/db";
import { enqueueEntitySync } from "@/lib/offline/repository";
import { exportLocalBackupJson } from "@/lib/offline/sync-engine";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ShopSettingsRecord } from "@/lib/types/domain";

export default function AdminSettingsPage() {
  const {
    ready,
    isOnline,
    authRequired,
    syncStatus,
    hasPinConfigured,
    refreshPinStatus,
    refreshSyncStatus,
    triggerSync,
    bumpRevision,
  } = usePos();
  const [form, setForm] = useState<ShopSettingsRecord | null>(null);
  const [newPin, setNewPin] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    getPosLocalDb()
      .shop_settings.get(1)
      .then((s) => {
        if (s) setForm(s);
      });
  }, [ready]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setErrorMsg(null);
    setNotice(null);
    if (form.gst_mode === "regular" && !form.gstin?.trim()) {
      setErrorMsg("Enter your GSTIN for Regular GST mode, or switch to Composition scheme.");
      return;
    }
    const updated = { ...form, updated_at: new Date().toISOString() };
    await getPosLocalDb().shop_settings.put(updated);
    await enqueueEntitySync("shop_settings", "upsert", updated as unknown as Record<string, unknown>);
    setNotice("Shop settings saved & queued for cloud sync!");
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  async function handleSetPin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^\d{4,6}$/.test(newPin)) {
      setErrorMsg("Enter a 4 to 6 digit number PIN.");
      return;
    }
    const hash = await hashAdminPinOffline(newPin);
    await getPosLocalDb().sync_meta.put({ key: "admin_pin_hash", value: hash });
    setNewPin("");
    await refreshPinStatus();
    setNotice("Shop lock PIN updated!");
  }

  async function handleRemovePin() {
    if (!window.confirm("Remove the offline screen lock PIN?")) return;
    await getPosLocalDb().sync_meta.delete("admin_pin_hash");
    await refreshPinStatus();
    setNotice("Screen lock PIN removed.");
  }

  async function handleSignOut() {
    if (!window.confirm("Sign out owner cloud sync session?")) return;
    try {
      await createSupabaseBrowserClient().auth.signOut({ scope: "local" });
    } catch {}
    void triggerSync();
    setNotice("Signed out. Billing still works offline.");
  }

  async function handleBackup() {
    const json = await exportLocalBackupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fresh-juice-point-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!form) return <main className="p-5 text-xs text-pos-muted">Loading settings...</main>;

  return (
    <main className="p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-pos-ink">Shop Settings</h1>
          <p className="text-xs text-pos-muted">Update your shop name, UPI ID, and stamp card rules.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {authRequired ? (
            <Link
              href="/admin/login"
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos-ink px-3.5 text-xs font-bold text-white"
            >
              <LogIn className="h-4 w-4" /> Owner Sign In
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-surface px-3.5 text-xs font-bold text-pos-ink"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          )}
          <button
            type="button"
            onClick={handleBackup}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-surface px-3.5 text-xs font-bold"
          >
            <Download className="h-4 w-4" /> Download Backup
          </button>
        </div>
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

      {/* Cloud Sync Status Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 text-xs shadow-sm">
        <div className="flex items-center gap-2.5">
          <Cloud className={`h-5 w-5 ${isOnline && !authRequired ? "text-pos-primary" : "text-pos-warning"}`} />
          <div>
            <p className="font-extrabold text-pos-ink">
              {!isOnline
                ? "Offline — changes saved on this device"
                : authRequired
                  ? "Sign in needed for cloud sync"
                  : `Cloud Sync Active · ${syncStatus.pendingCount} pending${
                      syncStatus.failedCount > 0 ? ` · ${syncStatus.failedCount} failed` : ""
                    }`}
            </p>
            <p className="text-[11px] text-pos-muted">
              {syncStatus.lastSyncedAt
                ? `Last synced ${new Date(syncStatus.lastSyncedAt).toLocaleString("en-IN")}`
                : "Not synced yet in this browser"}
              {syncStatus.lastError ? ` · Error: ${syncStatus.lastError}` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void triggerSync()}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-bg px-3.5 font-bold text-pos-ink"
        >
          <RefreshCw className="h-4 w-4" /> Sync Now
        </button>
      </section>

      <form onSubmit={handleSave} className="space-y-4">
        {/* Card 1: Shop Details */}
        <section className="rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-pos-ink mb-3">
            <Store className="h-5 w-5 text-pos-primary" />
            Shop Details &amp; Payment
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <label className="font-bold">
              Shop Name
              <input
                value={form.shop_name}
                onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-medium"
              />
            </label>
            <label className="font-bold">
              Shop Tagline
              <input
                value={form.tagline ?? ""}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm"
              />
            </label>
            <label className="font-bold">
              Shop Phone / WhatsApp
              <input
                placeholder="919876543210"
                value={form.whatsapp_phone ?? ""}
                onChange={(e) => setForm({ ...form, whatsapp_phone: e.target.value })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm tabular-nums"
              />
            </label>
            <label className="font-bold">
              UPI ID (for Payment QR)
              <input
                placeholder="yourshop@upi"
                value={form.upi_id ?? ""}
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm"
              />
            </label>
            <label className="font-bold">
              GST Number (Optional)
              <input
                value={form.gstin ?? ""}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                placeholder="Leave blank if no GST"
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm"
              />
            </label>
            <label className="font-bold">
              Bill Prefix
              <input
                maxLength={6}
                value={form.invoice_prefix}
                onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-bold"
              />
            </label>
          </div>
        </section>

        {/* Card 2: Free Juice Stamp Rules */}
        <section className="rounded-[14px] border border-pos-border bg-pos-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-pos-ink mb-3">
            <Star className="h-5 w-5 text-amber-500" />
            Free Juice Stamp Rules
          </h2>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <label className="font-bold">
              Stamps Needed for Free Juice
              <input
                type="number"
                min="2"
                max="30"
                value={form.sticker_board_size}
                onChange={(e) => setForm({ ...form, sticker_board_size: Number(e.target.value) })}
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>
            <label className="font-bold">
              Minimum Bill for 1 Stamp (₹)
              <input
                type="number"
                min="0"
                value={form.min_bill_for_sticker_paise / 100}
                onChange={(e) =>
                  setForm({ ...form, min_bill_for_sticker_paise: rupeesToPaise(Number(e.target.value)) })
                }
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>
            <label className="font-bold">
              Reward Valid Days
              <input
                type="number"
                min="1"
                max="365"
                value={form.default_reward_validity_days}
                onChange={(e) =>
                  setForm({ ...form, default_reward_validity_days: Number(e.target.value) })
                }
                className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-base font-bold tabular-nums"
              />
            </label>
          </div>
          <details className="mt-4 rounded-[10px] border border-pos-border bg-pos-bg p-3 text-xs">
            <summary className="cursor-pointer font-bold text-pos-ink">
              More shop details (GST mode, Address &amp; Social buttons)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="font-bold">
                GST Scheme
                <select
                  value={form.gst_mode}
                  onChange={(e) => setForm({ ...form, gst_mode: e.target.value as "regular" | "composition" })}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-white px-2 text-xs"
                >
                  <option value="composition">Composition (Bill of Supply)</option>
                  <option value="regular">Regular GST (Tax Invoice)</option>
                </select>
              </label>
              <label className="font-bold">
                Price Tax Mode
                <select
                  value={form.price_tax_mode}
                  onChange={(e) => setForm({ ...form, price_tax_mode: e.target.value as "inclusive" | "exclusive" })}
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-white px-2 text-xs"
                >
                  <option value="inclusive">Tax Inclusive</option>
                  <option value="exclusive">Tax Exclusive</option>
                </select>
              </label>
              <label className="font-bold">
                Shop Address
                <input
                  value={form.address_line ?? ""}
                  onChange={(e) => setForm({ ...form, address_line: e.target.value })}
                  placeholder="Street, Area"
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-white px-3 text-xs"
                />
              </label>
              <label className="font-bold">
                Google Review Link
                <input
                  type="url"
                  value={form.google_review_url ?? ""}
                  onChange={(e) => setForm({ ...form, google_review_url: e.target.value })}
                  placeholder="https://g.page/r/..."
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-white px-3 text-xs"
                />
              </label>
              <label className="font-bold">
                Instagram Link
                <input
                  type="url"
                  value={form.instagram_url ?? ""}
                  onChange={(e) => setForm({ ...form, instagram_url: e.target.value })}
                  placeholder="https://instagram.com/..."
                  className="mt-1 h-10 w-full rounded-[8px] border border-pos-border bg-white px-3 text-xs"
                />
              </label>
            </div>
          </details>

          <div className="mt-4">
            <button
              type="submit"
              className="inline-flex h-12 items-center gap-2 rounded-[10px] bg-pos-primary px-6 text-sm font-extrabold text-white shadow-sm"
            >
              <Check className="h-4 w-4" />
              Save Settings
            </button>
          </div>
        </section>
      </form>

      {/* Card 3: Screen Lock PIN */}
      <form
        onSubmit={handleSetPin}
        className="rounded-[14px] border border-pos-border bg-pos-surface p-5 space-y-2.5 shadow-sm max-w-md"
      >
        <h2 className="flex items-center gap-2 text-base font-extrabold text-pos-ink">
          <Lock className="h-5 w-5 text-pos-primary" />
          Screen Lock PIN
        </h2>
        <p className="text-xs text-pos-muted">Set a 4-digit PIN to lock the billing screen when you step away.</p>
        <div className="flex gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
            placeholder="4–6 digit PIN"
            className="h-11 flex-1 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm font-bold tabular-nums"
          />
          <button type="submit" className="h-11 rounded-[10px] bg-pos-ink px-5 text-xs font-extrabold text-white">
            Set PIN
          </button>
          {hasPinConfigured && (
            <button
              type="button"
              onClick={() => void handleRemovePin()}
              className="h-11 rounded-[10px] border border-pos-danger/40 bg-pos-danger-bg px-3 text-xs font-bold text-pos-danger"
            >
              Remove
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
