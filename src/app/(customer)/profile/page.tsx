"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, RefreshCw, Trash2 } from "lucide-react";
import { formatInr } from "@/lib/domain/money";
import { useCustomerMe } from "@/lib/hooks/useCustomerMe";
import { broadcastSyncPulse } from "@/lib/offline/saved-coupons";

export default function CustomerProfilePage() {
  const router = useRouter();
  const { data, loading, refreshing, refresh } = useCustomerMe();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [birthdayDraft, setBirthdayDraft] = useState<string | null>(null);
  const [consentDraft, setConsentDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const auth = Boolean(data?.authenticated && data?.customer);
  const name = nameDraft ?? data?.customer?.name ?? "";
  const phone = data?.customer?.phone ?? "";
  const birthday = birthdayDraft ?? data?.customer?.birthday ?? "";
  const consentOffers = consentDraft ?? Boolean(data?.customer?.consent_offers);
  const bills = data?.bills ?? [];

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/customer/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          birthday: birthday || "",
          consentOffers,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "Update failed");
      } else {
        setMsg("Profile saved.");
        setNameDraft(null);
        setBirthdayDraft(null);
        setConsentDraft(null);
        broadcastSyncPulse("customer_profile");
        await refresh();
      }
    } catch {
      setErr("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/customer/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  async function handleDeleteAccount() {
    if (!window.confirm("Delete your profile? Tax bill records remain anonymized as required by law.")) {
      return;
    }
    const res = await fetch("/api/customer/profile", { method: "DELETE" });
    if (res.ok) {
      router.push("/");
      router.refresh();
    }
  }

  if (loading) return <div className="customer-card h-64 animate-pulse bg-cream-soft/70" />;
  if (!auth) {
    return (
      <main className="customer-card p-6 text-center">
        <h1 className="font-display text-2xl font-extrabold text-berry-ink">Not signed in</h1>
        <Link
          href="/join?mode=login"
          className="btn-chunky btn-chunky-mango mt-4 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
        >
          Log in
        </Link>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-4 pb-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-3xl font-extrabold text-berry-ink">Profile</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Refresh visit history"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-grape shadow-sm"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-grape shadow-sm"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>
        </div>
      </header>

      <form onSubmit={handleSave} className="customer-card flex flex-col gap-3 p-4">
        <label className="flex flex-col gap-1 text-xs font-extrabold">
          Name
          <input
            required
            value={name}
            onChange={(e) => setNameDraft(e.target.value)}
            className="h-12 rounded-2xl border-2 border-berry-ink/15 px-3 text-sm font-bold"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-extrabold">
          Mobile number
          <input
            readOnly
            value={phone}
            className="h-12 rounded-2xl border-2 border-berry-ink/10 bg-cream px-3 text-sm font-bold text-berry-ink/70 tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-extrabold">
          Birthday (optional — for birthday treats)
          <input
            type="date"
            value={birthday}
            onChange={(e) => setBirthdayDraft(e.target.value)}
            className="h-12 rounded-2xl border-2 border-berry-ink/15 px-3 text-sm font-bold"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-cream px-3.5 py-3 text-xs font-extrabold text-berry-ink">
          <span>Receive offer messages on WhatsApp</span>
          <input
            type="checkbox"
            checked={consentOffers}
            onChange={(e) => setConsentDraft(e.target.checked)}
            className="h-5 w-5 accent-grape"
          />
        </label>
        {msg && <p className="rounded-xl bg-lime/20 px-3 py-2 text-xs font-bold text-[#28470F]">{msg}</p>}
        {err && <p className="rounded-xl bg-pos-danger-bg px-3 py-2 text-xs font-bold text-pos-danger">{err}</p>}
        <button
          type="submit"
          disabled={saving}
          className="btn-chunky btn-chunky-mango min-h-[48px] rounded-2xl font-display text-base font-bold disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save changes"}
        </button>
      </form>

      <section className="customer-card p-4">
        <h2 className="font-display text-lg font-bold text-berry-ink">Visit History</h2>
        {bills.length === 0 ? (
          <p className="mt-2 text-xs font-semibold text-berry-ink/60">Your paid bills will appear here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-berry-ink/10">
            {bills.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-extrabold text-berry-ink">{b.bill_number}</p>
                  <p className="text-berry-ink/60">{b.business_date} · {b.status}</p>
                  {b.discount_paise > 0 && (
                    <p className="mt-0.5 truncate text-[11px] font-bold text-lime-dark">
                      Saved {formatInr(b.discount_paise)}
                      {b.discount_label_snapshot ? ` (${b.discount_label_snapshot})` : ""}
                    </p>
                  )}
                </div>
                <span className="shrink-0 font-display text-base font-extrabold text-grape tabular-nums">
                  {formatInr(b.total_paise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-center justify-between px-1 text-xs">
        <Link href="/privacy" className="font-bold text-grape underline">Privacy notice</Link>
        <button
          type="button"
          onClick={handleDeleteAccount}
          className="inline-flex min-h-[44px] items-center gap-1 font-bold text-pos-danger"
        >
          <Trash2 className="h-4 w-4" />
          Request deletion
        </button>
      </div>
    </main>
  );
}
