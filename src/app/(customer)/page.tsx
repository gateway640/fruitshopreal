"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Gift,
  MapPinCheckInside,
  RefreshCw,
  Sparkles,
  TicketPercent,
  UserCircle2,
  UtensilsCrossed,
} from "lucide-react";
import {
  MangoIcon,
  StrawberryIcon,
  WatermelonIcon,
} from "@/components/customer/FruitIllustrations";
import { StickerBoard } from "@/components/customer/StickerBoard";
import { formatInr } from "@/lib/domain/money";
import { useCustomerMe } from "@/lib/hooks/useCustomerMe";
import { broadcastSyncPulse } from "@/lib/offline/saved-coupons";

export default function CustomerHomePage() {
  const {
    data,
    loading,
    refreshing,
    loadedAtMs,
    fetchError,
    justEarnedSticker,
    animateStickerKey,
    refresh,
  } = useCustomerMe();

  const [checkingIn, setCheckingIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCheckIn() {
    setCheckingIn(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/customer/checkin", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not check in right now.");
      } else {
        broadcastSyncPulse("customer_checkin");
        await refresh();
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
  const nowMs = loadedAtMs || 0;

  const readyRewards = (data?.rewards ?? []).filter(
    (r) => r.status === "ready" && (nowMs === 0 || new Date(r.expires_at).getTime() >= nowMs)
  );
  const readyCoupons = (data?.savedCoupons ?? []).filter(
    (c) => c.status === "unused" && (nowMs === 0 || new Date(c.expires_at).getTime() >= nowMs)
  );
  const totalReadyCount = readyRewards.length + readyCoupons.length;

  const firstName = data?.customer?.name.split(" ")[0] ?? "Friend";
  const isCheckedIn = Boolean(
    data?.activeCheckIn &&
      (nowMs === 0 || new Date(data.activeCheckIn.expires_at).getTime() > nowMs)
  );

  return (
    <main className="flex flex-col gap-5 pb-4">
      <header className="flex items-center justify-between gap-2">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mango shadow-sm">
            <MangoIcon className="h-8 w-8" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-extrabold leading-none text-berry-ink">
              {shopName}
            </p>
            <p className="mt-0.5 truncate text-xs font-bold text-grape">{tagline}</p>
          </div>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          {data?.authenticated && (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              aria-label="Refresh stickers and rewards"
              title="Refresh"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-grape shadow-sm ring-1 ring-berry-ink/10 transition active:scale-95 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>
          )}
          <Link
            href={data?.authenticated ? "/profile" : "/join?mode=login"}
            aria-label={data?.authenticated ? "Open profile" : "Sign in"}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-grape shadow-sm ring-1 ring-berry-ink/10"
          >
            <UserCircle2 className="h-6 w-6" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {justEarnedSticker && (
        <motion.div
          initial={{ y: -12, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          className="flex items-center justify-center gap-2 rounded-2xl bg-lime px-4 py-3 text-center text-sm font-extrabold text-[#1F340B] shadow-md"
          role="status"
        >
          <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
          New fruit sticker added!
        </motion.div>
      )}

      {fetchError && (
        <p className="rounded-2xl bg-pos-warning-bg px-3.5 py-2 text-center text-xs font-bold text-pos-warning">
          {fetchError} — showing last saved view
        </p>
      )}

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
              {totalReadyCount} ready {totalReadyCount === 1 ? "reward" : "rewards"}
            </p>

            <button
              type="button"
              disabled={checkingIn}
              onClick={handleCheckIn}
              className="btn-chunky btn-chunky-lime mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-5 font-display text-lg font-bold disabled:opacity-70"
            >
              {isCheckedIn ? (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  The counter can see you!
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
            completedBoards={data.customer.completed_boards}
            milestones={data.milestones}
            newestSlot={data.newestStickerSlot ?? null}
            animateKey={animateStickerKey}
          />

          {readyRewards.length > 0 && (
            <Link
              href="/rewards"
              className="customer-card flex items-center justify-between gap-3 border-2 border-lime-dark/60 bg-gradient-to-r from-[#F2FBE9] to-white p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime-dark text-white shadow-sm">
                  <Gift className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-lime-dark">
                    Reward Unlocked
                  </p>
                  <p className="truncate font-display text-lg font-extrabold leading-tight text-berry-ink">
                    {readyRewards[0]!.title}
                  </p>
                  <p className="truncate text-xs font-bold text-grape">
                    Valid till {new Date(readyRewards[0]!.expires_at).toLocaleDateString("en-IN")}
                    {readyRewards.length > 1 ? ` · +${readyRewards.length - 1} more` : ""}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-lime/30 px-3 py-1 text-xs font-extrabold text-[#23410B]">
                Use
              </span>
            </Link>
          )}

          {readyCoupons.length > 0 && (
            <Link
              href="/rewards"
              className="customer-card flex items-center justify-between gap-3 border-2 border-watermelon/60 bg-gradient-to-r from-[#FFF5F7] to-white p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-watermelon text-white shadow-sm">
                  <TicketPercent className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-watermelon">
                    Saved Gift Sticker
                  </p>
                  <p className="font-display text-lg font-extrabold leading-tight text-berry-ink">
                    {readyCoupons[0]!.discount_type === "percent"
                      ? `${readyCoupons[0]!.discount_value / 100}% OFF`
                      : `${formatInr(readyCoupons[0]!.discount_value)} OFF`}
                  </p>
                  <p className="truncate text-xs font-bold text-grape">
                    {readyCoupons[0]!.label}
                    {readyCoupons.length > 1 ? ` · +${readyCoupons.length - 1} more` : ""}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-watermelon/15 px-3 py-1 text-xs font-extrabold text-watermelon">
                Show
              </span>
            </Link>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/rewards"
              className="customer-card flex min-h-[84px] flex-col justify-between p-4"
            >
              <Gift className="h-6 w-6 text-watermelon" aria-hidden="true" />
              <div>
                <p className="font-display text-lg font-extrabold leading-tight text-berry-ink">
                  {totalReadyCount} Ready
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

          {readyCoupons.length > 0 && (
            <Link
              href="/rewards"
              className="customer-card flex items-center justify-between gap-3 border-2 border-watermelon/60 p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <TicketPercent className="h-7 w-7 shrink-0 text-watermelon" />
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase text-watermelon">
                    Saved Gift Sticker
                  </p>
                  <p className="font-display text-lg font-extrabold leading-tight text-berry-ink">
                    {readyCoupons[0]!.discount_type === "percent"
                      ? `${readyCoupons[0]!.discount_value / 100}% OFF`
                      : `${formatInr(readyCoupons[0]!.discount_value)} OFF`}
                  </p>
                  <p className="truncate text-xs font-bold text-grape">
                    {readyCoupons[0]!.label}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-mango/30 px-3 py-1 text-xs font-extrabold text-berry-ink">
                Open
              </span>
            </Link>
          )}

          <StickerBoard totalSlots={boardSize} filledCount={0} milestones={data?.milestones} />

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
