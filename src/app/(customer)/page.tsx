"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Gift,
  MapPinCheckInside,
  Sparkles,
  UserCircle2,
  UtensilsCrossed,
} from "lucide-react";
import {
  MangoIcon,
  StrawberryIcon,
  WatermelonIcon,
} from "@/components/customer/FruitIllustrations";
import { StickerBoard } from "@/components/customer/StickerBoard";

interface MeResponse {
  authenticated: boolean;
  shop: {
    shop_name: string;
    tagline: string | null;
    sticker_board_size: number;
  };
  customer?: {
    id: string;
    name: string;
    current_stickers: number;
    completed_boards: number;
    total_visits: number;
  };
  rewards?: Array<{ id: string; title: string; status: string }>;
  newestStickerSlot?: number | null;
  activeCheckIn?: { id: string; expires_at: string } | null;
}

export default function CustomerHomePage() {
  const [data, setData] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInMsg, setCheckedInMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/customer/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((json: MeResponse) => {
        if (!mounted) return;
        setData(json);
        if (json.activeCheckIn) {
          setCheckedInMsg("The counter can see you!");
        }
      })
      .catch(() => {
        if (mounted) {
          setData({
            authenticated: false,
            shop: {
              shop_name: "FreshSip Juice Bar",
              tagline: "Pressed fresh every glass",
              sticker_board_size: 10,
            },
          });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function handleCheckIn() {
    setCheckingIn(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/customer/checkin", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not check in right now.");
      } else {
        setCheckedInMsg("The counter can see you!");
      }
    } catch {
      setErrorMsg("Network error. Please try again or tell the counter your name.");
    } finally {
      setCheckingIn(false);
    }
  }

  const shopName = data?.shop.shop_name ?? "FreshSip Juice Bar";
  const tagline = data?.shop.tagline ?? "Pressed fresh every glass";
  const boardSize = data?.shop.sticker_board_size ?? 10;
  const readyRewards = (data?.rewards ?? []).filter((r) => r.status === "ready");
  const firstName = data?.customer?.name.split(" ")[0] ?? "Friend";

  return (
    <main className="flex flex-col gap-5 pb-4">
      <header className="flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-mango shadow-sm">
            <MangoIcon className="h-8 w-8" />
          </div>
          <div>
            <p className="font-display text-xl font-extrabold leading-none text-berry-ink">
              {shopName}
            </p>
            <p className="mt-0.5 text-xs font-bold text-grape">{tagline}</p>
          </div>
        </Link>
        <Link
          href={data?.authenticated ? "/profile" : "/join?mode=login"}
          aria-label={data?.authenticated ? "Open profile" : "Sign in"}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-grape shadow-sm ring-1 ring-berry-ink/10"
        >
          <UserCircle2 className="h-6 w-6" aria-hidden="true" />
        </Link>
      </header>

      {loading ? (
        <div className="customer-card h-64 animate-pulse bg-cream-soft/70" aria-busy="true" />
      ) : data?.authenticated && data.customer ? (
        <>
          <section className="rounded-[26px] bg-gradient-to-br from-[#FFE082] via-[#FFD166] to-[#FFB300] p-5 shadow-md">
            <p className="text-xs font-extrabold uppercase tracking-wide text-grape">
              Welcome back
            </p>
            <h1 className="mt-0.5 font-display text-3xl font-extrabold text-berry-ink">
              Hi, {firstName}!
            </h1>
            <p className="mt-1 text-sm font-semibold text-berry-ink/80">
              {data.customer.total_visits} {data.customer.total_visits === 1 ? "visit" : "visits"} ·{" "}
              {readyRewards.length} ready {readyRewards.length === 1 ? "reward" : "rewards"}
            </p>

            <button
              type="button"
              disabled={checkingIn}
              onClick={handleCheckIn}
              className="btn-chunky btn-chunky-lime mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-5 font-display text-lg font-bold disabled:opacity-70"
            >
              {checkedInMsg ? (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  {checkedInMsg}
                </>
              ) : (
                <>
                  <MapPinCheckInside className="h-5 w-5" aria-hidden="true" />
                  {checkingIn ? "Sending..." : "I'm here"}
                </>
              )}
            </button>
            {errorMsg && (
              <p className="mt-2 rounded-xl bg-white/90 px-3 py-2 text-xs font-bold text-pos-danger">
                {errorMsg}
              </p>
            )}
          </section>

          <StickerBoard
            totalSlots={boardSize}
            filledCount={data.customer.current_stickers}
            milestoneSlots={[5, boardSize].filter((n, i, a) => n <= boardSize && a.indexOf(n) === i)}
            newestSlot={data.newestStickerSlot ?? null}
          />

          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/rewards"
              className="customer-card flex min-h-[84px] flex-col justify-between p-4"
            >
              <Gift className="h-6 w-6 text-watermelon" aria-hidden="true" />
              <div>
                <p className="font-display text-lg font-extrabold leading-tight text-berry-ink">
                  {readyRewards.length} Ready
                </p>
                <p className="text-xs font-bold text-grape">Rewards box</p>
              </div>
            </Link>
            <Link
              href="/menu"
              className="customer-card flex min-h-[84px] flex-col justify-between p-4"
            >
              <UtensilsCrossed className="h-6 w-6 text-lime-dark" aria-hidden="true" />
              <div>
                <p className="font-display text-lg font-extrabold leading-tight text-berry-ink">
                  Fresh Menu
                </p>
                <p className="text-xs font-bold text-grape">Browse juices</p>
              </div>
            </Link>
          </div>
        </>
      ) : (
        <>
          {/* Signed-out Welcome Hero */}
          <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#FFE082] via-[#FFD166] to-[#FFB300] p-5 text-center shadow-lg">
            <motion.div
              animate={{ y: [0, -7, 0] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none absolute top-3 left-3 opacity-90"
            >
              <StrawberryIcon className="h-10 w-10 -rotate-12" />
            </motion.div>
            <motion.div
              animate={{ y: [0, 7, 0] }}
              transition={{ duration: 3.8, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none absolute top-4 right-3 opacity-90"
            >
              <WatermelonIcon className="h-11 w-11 rotate-12" />
            </motion.div>

            <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-3 py-1 text-xs font-extrabold text-grape">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Nothing to install
            </span>

            <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight text-berry-ink">
              Join and unlock your welcome reward
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-berry-ink/80">
              Collect a fruit sticker on every paid visit and earn free juices.
            </p>

            <motion.div
              animate={{ rotate: [0, -4, 4, 0] }}
              transition={{ duration: 2.6, repeat: Infinity, repeatDelay: 1.5 }}
              className="mx-auto my-5 flex h-24 w-24 items-center justify-center rounded-3xl bg-white shadow-xl ring-4 ring-white/60"
            >
              <Gift className="h-12 w-12 text-watermelon" aria-hidden="true" />
            </motion.div>

            <Link
              href="/join?mode=register"
              className="btn-chunky btn-chunky-watermelon flex min-h-[54px] w-full items-center justify-center rounded-2xl px-6 font-display text-lg font-bold"
            >
              Join now
            </Link>

            <Link
              href="/join?mode=login"
              className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-white/85 px-5 text-sm font-extrabold text-berry-ink ring-1 ring-berry-ink/10"
            >
              I already joined
            </Link>
          </section>

          <StickerBoard totalSlots={boardSize} filledCount={0} />

          <Link
            href="/menu"
            className="btn-chunky btn-chunky-grape flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold"
          >
            <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            View fresh menu
          </Link>
          <p className="text-center text-xs font-semibold text-berry-ink/60">
            <Link href="/privacy" className="underline">
              Privacy notice
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
