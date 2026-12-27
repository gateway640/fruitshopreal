"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, Gift, KeyRound, Lock, Phone, User } from "lucide-react";
import { broadcastSyncPulse } from "@/lib/offline/saved-coupons";
import { BrandLogo } from "@/components/shared/BrandLogo";

const CONFETTI = [
  { x: -75, y: -55, c: "#FFB300" },
  { x: -40, y: -80, c: "#FF4D6D" },
  { x: 0, y: -90, c: "#7CC243" },
  { x: 42, y: -76, c: "#5B2A86" },
  { x: 75, y: -52, c: "#FFB300" },
  { x: -58, y: -18, c: "#FF4D6D" },
  { x: 58, y: -18, c: "#7CC243" },
];

function JoinFormInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode =
    params.get("mode") === "login"
      ? "login"
      : params.get("mode") === "setup"
        ? "setup"
        : "register";
  const refCode = params.get("ref") ?? "";
  const refSrc = params.get("src") === "scan" ? "scan" : "share";

  const [mode, setMode] = useState<"register" | "login" | "setup">(initialMode);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pinRequired, setPinRequired] = useState(false);
  const [setupCode, setSetupCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<{ title: string; conditions_text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const endpoint =
        mode === "register"
          ? "/api/customer/register"
          : mode === "login"
            ? "/api/customer/login"
            : "/api/customer/setup-account";

      const payload =
        mode === "register"
          ? {
              name: name.trim(),
              phone,
              referralCode: refCode || null,
              referralChannel: refCode ? refSrc : null,
            }
          : mode === "login"
            ? { phone, ...(pin ? { pin } : {}) }
            : { phone, setupCode, newPin: pin };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok) {
        if (json.code === "ACCOUNT_EXISTS_NEEDS_SETUP_CODE") {
          setMode("setup");
        } else if (json.code === "PHONE_ALREADY_REGISTERED") {
          setMode("login");
        } else if (json.code === "PIN_REQUIRED") {
          setPinRequired(true);
        }
        setError(json.error ?? "Could not continue. Please check your details.");
        return;
      }

      if (mode === "register") {
        broadcastSyncPulse("customer_registered");
        setUnlocked(
          json.welcomeReward ?? {
            title: "Welcome Reward Ready!",
            conditions_text: "Show at the counter on your paid bill.",
          }
        );
      } else {
        broadcastSyncPulse("customer_logged_in");
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (unlocked) {
    return (
      <main className="customer-card relative overflow-hidden p-6 text-center">
        <div className="relative mx-auto my-4 flex h-28 w-28 items-center justify-center">
          {CONFETTI.map((dot, i) => (
            <motion.span
              key={i}
              initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
              animate={{ x: dot.x, y: dot.y, scale: 1, opacity: 0 }}
              transition={{ duration: 1, ease: "easeOut" }}
              style={{ backgroundColor: dot.c }}
              className="pointer-events-none absolute h-3.5 w-3.5 rounded-full"
            />
          ))}
          <motion.div
            initial={{ scale: 0.6 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 16 }}
            className="flex h-24 w-24 items-center justify-center rounded-3xl bg-mango text-berry-ink shadow-xl"
          >
            <Gift className="h-12 w-12" aria-hidden="true" />
          </motion.div>
        </div>

        <h1 className="font-display text-3xl font-extrabold text-berry-ink">
          Welcome Reward Unlocked!
        </h1>
        <p className="mt-2 font-display text-xl font-bold text-watermelon">{unlocked.title}</p>
        <p className="mt-1 text-sm font-semibold text-berry-ink/75">{unlocked.conditions_text}</p>

        <button
          type="button"
          onClick={() => {
            router.push("/");
            router.refresh();
          }}
          className="btn-chunky btn-chunky-lime mt-6 min-h-[52px] w-full rounded-2xl font-display text-lg font-bold"
        >
          Go to my sticker board
        </button>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-4 pb-6">
      <Link
        href="/"
        className="inline-flex min-h-[48px] w-fit items-center gap-1.5 rounded-full bg-white px-4 text-sm font-extrabold text-berry-ink shadow-sm"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </Link>

      <section className="customer-card p-5">
        <div className="mb-3 flex items-center justify-center gap-2">
          <BrandLogo alt="Fresh Juice Point" size={40} priority />
          <span className="font-display text-lg font-extrabold text-berry-ink">
            Fresh Juice Point
          </span>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-cream p-1">
          {(["register", "login"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setPinRequired(false);
                setError(null);
              }}
              className={[
                "min-h-[44px] rounded-xl text-sm font-extrabold transition",
                mode === m ? "bg-mango text-berry-ink shadow-sm" : "text-berry-ink/65",
              ].join(" ")}
            >
              {m === "register" ? "Join" : "Log in"}
            </button>
          ))}
        </div>

        <h1 className="font-display text-2xl font-extrabold text-berry-ink">
          {mode === "register"
            ? "Join in 5 seconds"
            : mode === "login"
              ? "Welcome back"
              : "Claim your counter account"}
        </h1>
        <p className="mt-1 text-xs font-semibold text-berry-ink/70">
          {mode === "register"
            ? "Enter only your name and mobile number."
            : mode === "login"
              ? "Enter your 10-digit mobile number."
              : "Enter the one-time setup code from the counter."}
        </p>

        {refCode && mode === "register" && (
          <p className="mt-2 rounded-xl bg-cream-soft px-3 py-1.5 text-xs font-extrabold text-grape">
            Invited with friend code {refCode.toUpperCase()} ({refSrc})
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
          {mode === "register" && (
            <label className="flex flex-col gap-1 text-xs font-extrabold text-berry-ink">
              Name
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grape" />
                <input
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="h-12 w-full rounded-2xl border-2 border-berry-ink/15 bg-cream/60 pr-3 pl-9 text-sm font-bold text-berry-ink focus:border-grape focus:outline-none"
                />
              </div>
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs font-extrabold text-berry-ink">
            Mobile number
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grape" />
              <input
                required
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                pattern="[6-9][0-9]{9}"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit mobile number"
                className="h-12 w-full rounded-2xl border-2 border-berry-ink/15 bg-cream/60 pr-3 pl-9 text-sm font-bold text-berry-ink tabular-nums focus:border-grape focus:outline-none"
              />
            </div>
          </label>

          {mode === "setup" && (
            <>
              <label className="flex flex-col gap-1 text-xs font-extrabold text-berry-ink">
                One-time setup code
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grape" />
                  <input
                    required
                    value={setupCode}
                    onChange={(e) => setSetupCode(e.target.value.toUpperCase())}
                    placeholder="ABCD2345"
                    className="h-12 w-full rounded-2xl border-2 border-berry-ink/15 bg-cream/60 pr-3 pl-9 text-sm font-bold tracking-widest text-berry-ink uppercase focus:border-grape focus:outline-none"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1 text-xs font-extrabold text-berry-ink">
                Choose a 4-digit PIN
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grape" />
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="[0-9]{4}"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="••••"
                    className="h-12 w-full rounded-2xl border-2 border-berry-ink/15 bg-cream/60 pr-3 pl-9 text-sm font-bold tracking-widest text-berry-ink focus:border-grape focus:outline-none"
                  />
                </div>
              </label>
            </>
          )}

          {mode === "login" && pinRequired && (
            <label className="flex flex-col gap-1 text-xs font-extrabold text-berry-ink">
              4-digit PIN
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grape" />
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="[0-9]{4}"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="h-12 w-full rounded-2xl border-2 border-berry-ink/15 bg-cream/60 pr-3 pl-9 text-sm font-bold tracking-widest text-berry-ink focus:border-grape focus:outline-none"
                />
              </div>
            </label>
          )}

          {error && (
            <p className="rounded-2xl bg-pos-danger-bg px-3 py-2.5 text-xs font-bold text-pos-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-chunky btn-chunky-watermelon min-h-[52px] w-full rounded-2xl font-display text-lg font-bold disabled:opacity-60"
          >
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Join & unlock gift"
                : mode === "login"
                  ? "Log in"
                  : "Link my account"}
          </button>
        </form>
      </section>
    </main>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={<div className="customer-card h-80 animate-pulse bg-cream-soft/70" />}>
      <JoinFormInner />
    </Suspense>
  );
}
