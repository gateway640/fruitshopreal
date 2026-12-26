"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloudOff, Lock } from "lucide-react";
import { getPosLocalDb } from "@/lib/offline/db";
import { ensureLocalSeedData } from "@/lib/offline/seed-local";
import { getSyncStatusSummary, runPosSyncOnce, type SyncStatusSummary } from "@/lib/offline/sync-engine";
import { verifyAdminPinOffline } from "@/lib/offline/crypto-local";

interface PosContextValue {
  ready: boolean;
  isOnline: boolean;
  authRequired: boolean;
  syncStatus: SyncStatusSummary;
  triggerSync: () => Promise<void>;
  refreshSyncStatus: () => Promise<void>;
  lockPos: () => void;
  hasPinConfigured: boolean;
  refreshPinStatus: () => Promise<void>;
  dataRevision: number;
  bumpRevision: () => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export function usePos() {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error("usePos must be used inside PosProvider");
  return ctx;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function PosProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
  const [ready, setReady] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [signedInOnce, setSignedInOnce] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [dataRevision, setDataRevision] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatusSummary>({
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const bumpRevision = useCallback(() => setDataRevision((r) => r + 1), []);

  const refreshSyncStatus = useCallback(async () => {
    const summary = await getSyncStatusSummary();
    setSyncStatus(summary);
  }, []);

  const refreshPinStatus = useCallback(async () => {
    const db = getPosLocalDb();
    const rec = await db.sync_meta.get("admin_pin_hash");
    setPinHash(rec?.value ?? null);
  }, []);

  const triggerSync = useCallback(async () => {
    const res = await runPosSyncOnce();
    setAuthRequired(res.authRequired);
    if (!res.authRequired && navigator.onLine) {
      const db = getPosLocalDb();
      await db.sync_meta.put({ key: "cloud_signed_in_once", value: "1" }).catch(() => {});
      setSignedInOnce(true);
    }
    await refreshSyncStatus();
    if (res.pushed > 0 || res.pulled > 0) {
      bumpRevision();
    }
  }, [bumpRevision, refreshSyncStatus]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = getPosLocalDb();
      await ensureLocalSeedData(db);
      const pinRec = await db.sync_meta.get("admin_pin_hash");
      const signedInRec = await db.sync_meta.get("cloud_signed_in_once");
      const summary = await getSyncStatusSummary();
      if (cancelled) return;
      setPinHash(pinRec?.value ?? null);
      setSignedInOnce(Boolean(signedInRec?.value));
      setLocked(Boolean(pinRec?.value));
      setSyncStatus(summary);
      setReady(true);
      if (navigator.onLine) {
        const res = await runPosSyncOnce();
        if (!cancelled) {
          setAuthRequired(res.authRequired);
          await refreshSyncStatus();
          bumpRevision();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bumpRevision, refreshSyncStatus]);

  // Re-check sync when returning from /admin/login or regaining connectivity,
  // and poll every 5s while online & signed in so new customer sign-ups appear live.
  useEffect(() => {
    if (!ready || !isOnline) return undefined;
    const t = setTimeout(() => {
      void triggerSync();
    }, 400);
    if (authRequired) return () => clearTimeout(t);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void triggerSync();
      }
    }, 2000);
    return () => {
      clearTimeout(t);
      clearInterval(interval);
    };
  }, [isOnline, ready, authRequired, pathname, triggerSync]);

  // Auto-lock on inactivity (default 10 min) only when owner has set a PIN
  useEffect(() => {
    if (!pinHash || locked) return;
    let timer = setTimeout(() => setLocked(true), 10 * 60 * 1000);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setLocked(true), 10 * 60 * 1000);
    };
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [pinHash, locked]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!pinHash) return;
    const ok = await verifyAdminPinOffline(pinInput, pinHash);
    if (!ok) {
      setPinError("Incorrect PIN. Try again.");
      setPinInput("");
      return;
    }
    setPinError(null);
    setPinInput("");
    setLocked(false);
  }

  return (
    <PosContext.Provider
      value={{
        ready,
        isOnline,
        authRequired,
        syncStatus,
        triggerSync,
        refreshSyncStatus,
        lockPos: () => {
          if (pinHash) setLocked(true);
        },
        hasPinConfigured: Boolean(pinHash),
        refreshPinStatus,
        dataRevision,
        bumpRevision,
      }}
    >
      <div className="flex min-h-dvh flex-col">
        {authRequired && !signedInOnce && !bannerDismissed && isOnline && pathname !== "/admin/login" && (
          <div
            role="alert"
            className="no-print flex items-center justify-between gap-3 border-b border-pos-warning/40 bg-pos-warning-bg px-4 py-2 text-xs font-semibold text-pos-warning"
          >
            <span className="flex items-center gap-2">
              <CloudOff className="h-4 w-4 shrink-0" />
              Sign in once to connect your shop and load registered customers.
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/admin/login"
                className="shrink-0 rounded-[8px] bg-pos-ink px-3 py-1.5 text-[11px] font-bold text-white"
              >
                Sign in →
              </Link>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                className="rounded-[8px] px-2 py-1 text-[11px] font-bold text-pos-muted hover:text-pos-ink"
              >
                Later
              </button>
            </div>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>

      {locked && pinHash && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Unlock POS"
        >
          <form
            onSubmit={handleUnlock}
            className="w-full max-w-xs rounded-[12px] border border-pos-border bg-pos-surface p-6 text-center shadow-2xl"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pos-primary/10 text-pos-primary">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-lg font-bold text-pos-ink">POS Locked</h2>
            <p className="mt-1 text-xs text-pos-muted">Enter your offline unlock PIN</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
              placeholder="••••"
              aria-label="Admin PIN"
              className="mt-4 h-12 w-full rounded-[10px] border border-pos-border bg-pos-bg text-center text-xl font-bold tracking-[0.4em] text-pos-ink focus:border-pos-primary focus:outline-none"
            />
            {pinError && <p className="mt-2 text-xs font-semibold text-pos-danger">{pinError}</p>}
            <button
              type="submit"
              className="mt-4 h-12 w-full rounded-[10px] bg-pos-primary text-sm font-bold text-white"
            >
              Unlock
            </button>
          </form>
        </div>
      )}
    </PosContext.Provider>
  );
}
