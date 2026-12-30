"use client";

import { motion } from "framer-motion";
import { Award, Check, Gift } from "lucide-react";
import type { CustomerMilestoneDto } from "@/lib/types/domain";
import { FRUIT_ORDER, FruitIcon } from "./FruitIllustrations";

interface StickerBoardProps {
  totalSlots?: number;
  filledCount: number;
  completedBoards?: number;
  milestones?: readonly CustomerMilestoneDto[];
  milestoneSlots?: readonly number[];
  newestSlot?: number | null;
  animateKey?: string | null;
}

const TILTS = [-7, 5, -4, 6, -5, 4, -6, 7, -4, 5];

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function StickerBoard({
  totalSlots = 10,
  filledCount,
  completedBoards = 0,
  milestones,
  milestoneSlots,
  newestSlot = null,
  animateKey = null,
}: StickerBoardProps) {
  const safeTotal = Math.max(2, totalSlots);
  const slots = Array.from({ length: safeTotal }, (_, idx) => idx + 1);

  const milestoneMap = new Map<number, string>();
  if (milestones && milestones.length > 0) {
    for (const m of milestones) {
      if (m.slot <= safeTotal) milestoneMap.set(m.slot, m.label);
    }
  } else {
    const fallbackSlots = milestoneSlots ?? [Math.min(5, safeTotal), safeTotal];
    for (const s of fallbackSlots) {
      if (s <= safeTotal) milestoneMap.set(s, s === safeTotal ? "FREE JUICE" : "REWARD");
    }
  }

  const orderedMilestoneSlots = [...milestoneMap.keys()].sort((a, b) => a - b);
  const nextMilestone =
    orderedMilestoneSlots.find((m) => m > filledCount) ??
    orderedMilestoneSlots[orderedMilestoneSlots.length - 1] ??
    safeTotal;
  const remaining = Math.max(0, nextMilestone - filledCount);
  const highlightSlot = newestSlot ?? (animateKey && filledCount > 0 ? filledCount : null);

  return (
    <section className="customer-card p-4 sm:p-5" aria-label="Loyalty sticker board">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold leading-tight text-berry-ink">
            Your Sticker Board
          </h2>
          <p className="text-sm font-semibold text-grape">
            {remaining === 0
              ? "Reward unlocked! Show at counter."
              : `${remaining} more ${remaining === 1 ? "visit" : "visits"} to your reward`}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="rounded-full bg-cream-soft px-3 py-1 text-sm font-extrabold text-berry-ink tabular-nums">
            {filledCount}/{safeTotal}
          </div>
          {completedBoards > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-lime/25 px-2 py-0.5 text-[10px] font-extrabold text-[#28470F]">
              <Award className="h-3 w-3" aria-hidden="true" />
              {completedBoards} {completedBoards === 1 ? "board" : "boards"} done
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {slots.map((slot) => {
          const filled = slot <= filledCount;
          const badgeLabel = milestoneMap.get(slot);
          const isMilestone = badgeLabel !== undefined;
          const isNewest = highlightSlot === slot && filled;
          const tilt = TILTS[(slot - 1) % TILTS.length] ?? 0;
          const fruit = FRUIT_ORDER[(slot - 1) % FRUIT_ORDER.length]!;

          return (
            <div key={slot} className="relative flex flex-col items-center">
              <motion.div
                key={isNewest && animateKey ? `${slot}-${animateKey}` : String(slot)}
                initial={isNewest ? { scale: 1.6, rotate: tilt - 18, opacity: 0.35 } : false}
                animate={{ scale: 1, rotate: filled ? tilt : 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 360, damping: 16 }}
                className={[
                  "flex aspect-square w-full min-w-[48px] max-w-[68px] items-center justify-center rounded-full transition-colors",
                  filled
                    ? isMilestone
                      ? "bg-lime/20 ring-2 ring-lime-dark shadow-sm"
                      : "bg-cream-soft ring-2 ring-mango shadow-sm"
                    : "border-2 border-dashed border-berry-ink/25 bg-cream/70",
                  isMilestone && !filled ? "border-watermelon bg-watermelon/10" : "",
                ].join(" ")}
                aria-label={`Slot ${slot}${filled ? ", collected" : ""}${isMilestone ? `, ${badgeLabel} reward${filled ? " unlocked" : ""}` : ""}`}
              >
                {filled ? (
                  <FruitIcon kind={fruit} className="h-9 w-9 sm:h-11 sm:w-11" />
                ) : isMilestone ? (
                  <Gift className="h-5 w-5 text-watermelon" aria-hidden="true" />
                ) : (
                  <span className="text-xs font-extrabold text-berry-ink/40 tabular-nums">
                    {slot}
                  </span>
                )}
              </motion.div>

              {isMilestone && filled && (
                <span
                  className="absolute -top-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-lime-dark text-white shadow ring-2 ring-white"
                  aria-hidden="true"
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}

              {isMilestone && (
                <span
                  className={[
                    "mt-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-extrabold leading-none text-white sm:text-[10px]",
                    filled ? "bg-lime-dark" : "bg-grape",
                  ].join(" ")}
                >
                  {badgeLabel}
                  {filled ? " ✓" : ""}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {orderedMilestoneSlots.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-dashed border-berry-ink/15 pt-2.5">
          {orderedMilestoneSlots.map((slot) => {
            const label = milestoneMap.get(slot)!;
            const unlocked = filledCount >= slot;
            const left = slot - filledCount;
            return (
              <span
                key={`summary-${slot}`}
                className={[
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold",
                  unlocked
                    ? "bg-lime/25 text-[#23410B]"
                    : "bg-cream-soft text-grape",
                ].join(" ")}
              >
                {unlocked && <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />}
                {ordinal(slot)}: {label}
                {!unlocked && left > 0 ? ` (${left} more)` : ""}
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
