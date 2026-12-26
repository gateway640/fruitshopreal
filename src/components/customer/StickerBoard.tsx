"use client";

import { motion } from "framer-motion";
import { Gift } from "lucide-react";
import { FRUIT_ORDER, FruitIcon } from "./FruitIllustrations";

interface StickerBoardProps {
  totalSlots?: number;
  filledCount: number;
  milestoneSlots?: readonly number[];
  newestSlot?: number | null;
}

const TILTS = [-7, 5, -4, 6, -5, 4, -6, 7, -4, 5];

export function StickerBoard({
  totalSlots = 10,
  filledCount,
  milestoneSlots = [5, 10],
  newestSlot = null,
}: StickerBoardProps) {
  const slots = Array.from({ length: totalSlots }, (_, idx) => idx + 1);
  const nextMilestone =
    milestoneSlots.find((m) => m > filledCount) ?? milestoneSlots[milestoneSlots.length - 1] ?? totalSlots;
  const remaining = Math.max(0, nextMilestone - filledCount);

  return (
    <section className="customer-card p-4 sm:p-5" aria-label="Loyalty sticker board">
      <div className="mb-3 flex items-center justify-between gap-2">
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
        <div className="rounded-full bg-cream-soft px-3 py-1 text-sm font-extrabold text-berry-ink tabular-nums">
          {filledCount}/{totalSlots}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {slots.map((slot) => {
          const filled = slot <= filledCount;
          const isMilestone = milestoneSlots.includes(slot);
          const isNewest = newestSlot === slot;
          const tilt = TILTS[(slot - 1) % TILTS.length] ?? 0;
          const fruit = FRUIT_ORDER[(slot - 1) % FRUIT_ORDER.length]!;

          return (
            <div key={slot} className="relative flex flex-col items-center">
              <motion.div
                initial={isNewest ? { scale: 1.55, rotate: tilt - 14, opacity: 0.4 } : false}
                animate={{ scale: 1, rotate: filled ? tilt : 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 360, damping: 18 }}
                className={[
                  "flex aspect-square w-full min-w-[48px] max-w-[68px] items-center justify-center rounded-full transition-colors",
                  filled
                    ? "bg-cream-soft ring-2 ring-mango shadow-sm"
                    : "border-2 border-dashed border-berry-ink/25 bg-cream/70",
                  isMilestone && !filled ? "border-watermelon bg-watermelon/10" : "",
                ].join(" ")}
                aria-label={`Slot ${slot}${filled ? ", collected" : ""}${isMilestone ? ", reward milestone" : ""}`}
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

              {isMilestone && (
                <span className="mt-1 rounded-full bg-grape px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {slot === 5 ? "10%" : "FREE"}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
