"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePos } from "@/components/admin/PosProvider";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { getPosLocalDb } from "@/lib/offline/db";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const { triggerSync } = usePos();
  const [mode, setMode] = useState<"login" | "setup">("login");
  const [canBootstrap, setCanBootstrap] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/pos/auth/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((json: { canBootstrap?: boolean; needsSetup?: boolean }) => {
        if (json.canBootstrap) {
          setCanBootstrap(true);
          setMode("setup");
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "setup") {
        const bootRes = await fetch("/api/pos/auth/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const bootJson = await bootRes.json();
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
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-[14px] border border-pos-border bg-pos-surface p-6 shadow-sm"
      >
        <div className="mb-4 flex flex-col items-center text-center">
          <BrandLogo alt="Fresh Juice Point" size={64} priority className="mb-2 drop-shadow-sm" />
          <p className="text-sm font-extrabold tracking-tight text-pos-primary">Fresh Juice Point</p>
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
    </main>
  );
}
