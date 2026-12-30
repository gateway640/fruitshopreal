"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { BrandBanner } from "@/components/shared/BrandLogo";
import { getPosLocalDb } from "@/lib/offline/db";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface AuthStatusResponse {
  configured?: boolean;
  needsSetup?: boolean;
  canBootstrap?: boolean;
  error?: string;
  session?: {
    authenticated: boolean;
    email: string | null;
    isAdmin: boolean;
  };
}

export default function AdminLoginPage() {
  const router = useRouter();
  const { triggerSync } = usePos();
  const [mode, setMode] = useState<"login" | "setup">("login");
  const [canBootstrap, setCanBootstrap] = useState(false);
  const [nonAdminEmail, setNonAdminEmail] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [loading, setLoading] = useState(false);

  const checkServerAuthStatus = useCallback(async (): Promise<AuthStatusResponse | null> => {
    try {
      const res = await fetch("/api/pos/auth/status", { cache: "no-store" });
      if (!res.ok) return null;
      return (await res.json()) as AuthStatusResponse;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const json = await checkServerAuthStatus();
      if (!json) return;
      if (json.canBootstrap) {
        setCanBootstrap(true);
        setMode("setup");
      }
      if (json.session?.authenticated && !json.session.isAdmin) {
        setNonAdminEmail(json.session.email ?? "signed-in account");
      } else if (json.session?.authenticated && json.session.isAdmin) {
        setNotice(`Signed in as ${json.session.email ?? "owner"}. Syncing your shop...`);
        await triggerSync();
        router.push("/admin");
        router.refresh();
      }
    })();
  }, [checkServerAuthStatus, router, triggerSync]);

  const adminGrantSql = nonAdminEmail
    ? `update auth.users\nset raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb\nwhere lower(email) = lower('${nonAdminEmail.replace(/'/g, "''")}');`
    : "";

  async function handleRecheckRole() {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.refreshSession().catch(() => {});
      const status = await checkServerAuthStatus();
      if (status?.session?.authenticated && status.session.isAdmin) {
        setNonAdminEmail(null);
        await getPosLocalDb().sync_meta.put({ key: "cloud_signed_in_once", value: "1" });
        await triggerSync();
        router.push("/admin");
        router.refresh();
        return;
      }
      if (!status?.session?.authenticated) {
        setNonAdminEmail(null);
        setError("Session ended. Please sign in again.");
        return;
      }
      setError("Admin role is still not set on this user in Supabase. Run the SQL above and try again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify admin role.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOutLocal() {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut({ scope: "local" });
      setNonAdminEmail(null);
    } catch {
      setNonAdminEmail(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "setup") {
        const bootRes = await fetch("/api/pos/auth/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const bootJson = (await bootRes.json()) as { error?: string };
        if (!bootRes.ok) {
          setError(bootJson.error ?? "Could not create owner account.");
          return;
        }
      }

      const { error: signErr } = await supabase.auth.signInWithPassword({ email, password });
      if (signErr) {
        setError(signErr.message);
        return;
      }

      // Verify the server ACTUALLY received the session cookie AND sees `app_metadata.role = "admin"`
      const status = await checkServerAuthStatus();
      if (!status?.session?.authenticated) {
        setError(
          "Sign-in succeeded in Supabase, but the session cookie did not reach the server. Reload the page and check cookies or site URL settings."
        );
        return;
      }
      if (!status.session.isAdmin) {
        setNonAdminEmail(status.session.email ?? email.trim());
        return;
      }

      await getPosLocalDb().sync_meta.put({ key: "cloud_signed_in_once", value: "1" });
      await triggerSync();
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect to Supabase Auth.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      {nonAdminEmail ? (
        <section className="w-full max-w-md rounded-[14px] border border-pos-warning/50 bg-pos-surface p-6 shadow-sm">
          <div className="mb-3 flex flex-col items-center text-center">
            <div className="mb-2 w-full max-w-[260px] overflow-hidden rounded-[12px] bg-[#FBD834] p-2 shadow-sm">
              <BrandBanner alt="Sip n' Smile" priority />
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-pos-warning-bg px-3 py-1 text-xs font-bold text-pos-warning">
              <ShieldAlert className="h-3.5 w-3.5" />
              Admin role needed
            </div>
          </div>

          <h1 className="text-center text-lg font-bold text-pos-ink">
            You&apos;re signed in, one step left
          </h1>
          <p className="mt-1.5 text-center text-xs text-pos-muted">
            Signed in as <strong className="text-pos-ink">{nonAdminEmail}</strong>, but this user
            does not have <code>app_metadata.role = &quot;admin&quot;</code> yet. Run this once in
            your <strong>Supabase SQL Editor</strong>:
          </p>

          <div className="mt-3 rounded-[10px] border border-pos-border bg-pos-bg p-3">
            <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-pos-ink">
              {adminGrantSql}
            </pre>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(adminGrantSql);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 1800);
                } catch {}
              }}
              className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-pos-border bg-white px-2.5 text-[11px] font-bold text-pos-ink"
            >
              {copiedSql ? <Check className="h-3.5 w-3.5 text-pos-primary" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql ? "Copied SQL" : "Copy SQL"}
            </button>
          </div>

          {error && (
            <p className="mt-3 rounded-[8px] bg-pos-danger-bg px-3 py-2 text-xs font-semibold text-pos-danger">
              {error}
            </p>
          )}

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRecheckRole()}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-pos-primary text-sm font-bold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Checking..." : "I Ran It — Refresh & Continue"}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSignOutLocal()}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-pos-border bg-pos-bg text-xs font-bold text-pos-ink"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out &amp; switch account
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm rounded-[14px] border border-pos-border bg-pos-surface p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-col items-center text-center">
            <div className="w-full overflow-hidden rounded-[12px] bg-[#FBD834] p-2.5 shadow-sm">
              <BrandBanner alt="Sip n' Smile" priority />
            </div>
          </div>
          <h1 className="text-center text-xl font-bold text-pos-ink">
            {mode === "setup" ? "Create Shop Owner Login" : "Shop Owner Sign In"}
          </h1>
          <p className="mt-1 text-center text-xs text-pos-muted">
            {mode === "setup"
              ? "First-time setup: create your owner login to connect your shop."
              : "Sign in once to connect your shop and load your customers."}
          </p>

          {canBootstrap && (
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-[8px] bg-pos-bg p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("setup")}
                className={`h-8 rounded-[6px] ${mode === "setup" ? "bg-white text-pos-ink shadow-sm" : "text-pos-muted"}`}
              >
                First-time setup
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`h-8 rounded-[6px] ${mode === "login" ? "bg-white text-pos-ink shadow-sm" : "text-pos-muted"}`}
              >
                Sign in
              </button>
            </div>
          )}

          <label className="mt-4 flex flex-col gap-1 text-xs font-semibold text-pos-ink">
            Owner Email
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@yourshop.com"
              className="h-12 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm"
            />
          </label>
          <label className="mt-3 flex flex-col gap-1 text-xs font-semibold text-pos-ink">
            Password {mode === "setup" ? "(min 8 characters)" : ""}
            <input
              required
              type="password"
              minLength={mode === "setup" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-sm"
            />
          </label>
          {notice && (
            <p className="mt-3 rounded-[8px] bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {notice}
            </p>
          )}
          {error && (
            <p className="mt-3 rounded-[8px] bg-pos-danger-bg px-3 py-2 text-xs font-semibold text-pos-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="mt-4 h-12 w-full rounded-[10px] bg-pos-primary text-sm font-bold text-white disabled:opacity-60"
          >
            {loading
              ? mode === "setup"
                ? "Creating owner account..."
                : "Signing in..."
              : mode === "setup"
                ? "Create Account"
                : "Sign In"}
          </button>
        </form>
      )}
    </main>
  );
}
