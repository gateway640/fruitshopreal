"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloudOff, Lock } from "lucide-react";
import { getPosLocalDb } from "@/lib/offline/db";
import { ensureLocalSeedData } from "@/lib/offline/seed-local";
import { subscribeSyncPulse } from "@/lib/offline/saved-coupons";
import {
  getSyncStatusSummary,
  runPosSyncOnce,
  type SyncAuthState,
  type SyncStatusSummary,
} from "@/lib/offline/sync-engine";
import { verifyAdminPinOffline } from "@/lib/offline/crypto-local";

interface PosContextValue {
  ready: boolean;
  isOnline: boolean;
  authRequired: boolean;
  authState: SyncAuthState;
  signedInEmail: string | null;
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

const POLL_INTERVAL_MS = 6000;

export function PosProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
  const [ready, setReady] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authState, setAuthState] = useState<SyncAuthState>("ok");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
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
  const mountedRef = useRef(true);

  const bumpRevision = useCallback(() => setDataRevision((r) => r + 1), []);

  const refreshSyncStatus = useCallback(async () => {
    const summary = await getSyncStatusSummary();
    if (mountedRef.current) setSyncStatus(summary);
  }, []);

  const refreshPinStatus = useCallback(async () => {
    const db = getPosLocalDb();
    const rec = await db.sync_meta.get("admin_pin_hash");
    if (mountedRef.current) setPinHash(rec?.value ?? null);
  }, []);

  const triggerSync = useCallback(async () => {
    const res = await runPosSyncOnce();
    if (!mountedRef.current) return;
    setAuthRequired(res.authRequired);
    setAuthState(res.authState);
    setSignedInEmail(res.signedInEmail);
    if (res.authState === "ok") {
      setBannerDismissed(false);
    }
    await refreshSyncStatus();
    if (res.pushed > 0 || res.pulled > 0) {
      bumpRevision();
    }
  }, [bumpRevision, refreshSyncStatus]);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const db = getPosLocalDb();
      await ensureLocalSeedData(db);
      const pinRec = await db.sync_meta.get("admin_pin_hash");
      const summary = await getSyncStatusSummary();
      if (!mountedRef.current) return;
      setPinHash(pinRec?.value ?? null);
      setLocked(Boolean(pinRec?.value));
      setSyncStatus(summary);
      setReady(true);
    })();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Single smart sync loop: runs on mount/ready, online, focus, BroadcastChannel pulse,
  // and gently every 6s when tab is visible. Zero overlapping runs or needless re-renders!
  useEffect(() => {
    if (!ready || !isOnline) return undefined;

    const kick = window.setTimeout(() => {
      void triggerSync();
    }, 0);
    if (authRequired) return () => window.clearTimeout(kick);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void triggerSync();
      }
    }, POLL_INTERVAL_MS);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === "visible") {
        void triggerSync();
      }
    };
    const unsubPulse = subscribeSyncPulse(() => void triggerSync());

    window.addEventListener("focus", onVisibleOrFocus);
    document.addEventListener("visibilitychange", onVisibleOrFocus);

    return () => {
      window.clearTimeout(kick);
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisibleOrFocus);
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      unsubPulse();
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
        authState,
        signedInEmail,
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
        {(authRequired || authState === "misconfigured") &&
          !bannerDismissed &&
          isOnline &&
          pathname !== "/admin/login" && (
            <div
              role="alert"
              className="no-print flex items-center justify-between gap-3 border-b border-pos-warning/40 bg-pos-warning-bg px-4 py-2 text-xs font-semibold text-pos-warning"
            >
              <span className="flex items-center gap-2">
                <CloudOff className="h-4 w-4 shrink-0" />
                {authState === "forbidden"
                  ? `Signed in${signedInEmail ? ` as ${signedInEmail}` : ""}, but this account is missing admin permission.`
                  : authState === "misconfigured"
                    ? "Supabase environment variables are missing on this server."
                    : "Cloud session expired — sign in to sync customers, stickers & coupons."}
              </span>
              <div className="flex items-center gap-2">
                {authState !== "misconfigured" && (
                  <Link
                    href="/admin/login"
                    className="shrink-0 rounded-[8px] bg-pos-ink px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    {authState === "forbidden" ? "Fix admin access →" : "Sign in →"}
                  </Link>
                )}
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
