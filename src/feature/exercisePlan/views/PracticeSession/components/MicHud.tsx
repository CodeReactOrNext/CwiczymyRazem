import { cn } from "assets/lib/utils";
import { motion } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import { useState } from "react";

import { useNoteScore } from "../contexts/NoteMatchingContext";
import { getAccuracyDisplay } from "../hooks/noteMatchingFeedback";

/** Mirrors the multiplier curve in useNoteMatching: min(8, floor(combo / 5) + 1). */
export const MAX_MULTIPLIER = 8;
export const COMBO_PER_MULTIPLIER = 5;

const RING_RADIUS = 42;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_PX = { docked: 76, full: 104, strip: 42 };

/** Ring warms up as the multiplier climbs: cyan -> amber -> orange. */
export const getMultiplierTier = (multiplier: number) => {
  if (multiplier >= 6)
    return { from: "#fb923c", text: "text-orange-400" };
  if (multiplier >= 3)
    return { from: "#fbbf24", text: "text-amber-400" };
  return { from: "#67e8f9", text: "text-cyan-400" };
};

/**
 * Whether the multiplier got where it is by climbing. Only a climb earns the
 * pop: a missed note drops it back to ×1 without fanfare. The first value
 * counts as a climb, so the number still pops in when the HUD appears.
 */
export function useMultiplierRose(multiplier: number) {
  const [last, setLast] = useState({ value: multiplier, rose: true });
  if (last.value === multiplier) return last.rose;
  const next = { value: multiplier, rose: multiplier > last.value };
  setLast(next);
  return next.rose;
}

/**
 * The game HUD shown when mic mode is active: score and accuracy alongside a
 * combo ring that fills toward the next multiplier. `variant="full"` is the
 * enlarged full-screen layout (big score with accuracy stacked underneath),
 * `"strip"` the low one on the strip over the tab: one line, with no box.
 */
export const MicHud = ({
  className,
  variant = "docked",
}: {
  className?: string;
  variant?: "docked" | "full" | "strip";
}) => {
  const { t } = useTranslation("session");
  const { gameState, sessionAccuracy, sessionStats } = useNoteScore();
  const { score, combo, multiplier } = gameState;

  const full = variant === "full";
  const strip = variant === "strip";
  const ringPx = RING_PX[variant];
  const accuracy = getAccuracyDisplay(sessionAccuracy, sessionStats);
  const accuracyHint =
    accuracy.kind === "value" ? undefined : t(`hud.${accuracy.kind}_hint`, accuracy.hint);
  const accuracyText =
    accuracy.kind === "silent" ? t("hud.no_notes", accuracy.text) : accuracy.text;
  const tier = getMultiplierTier(multiplier);
  const multiplierRose = useMultiplierRose(multiplier);

  const comboProgress =
    multiplier >= MAX_MULTIPLIER
      ? 1
      : (combo % COMBO_PER_MULTIPLIER) / COMBO_PER_MULTIPLIER;
  const ringOffset = RING_CIRCUMFERENCE * (1 - comboProgress);

  return (
    <div
      // Filmed above the board by a video take (feature/takes).
      data-take-region='score'
      className={cn(
        "flex shrink-0 items-center duration-slow animate-in fade-in slide-in-from-right-4",
        full
          ? "gap-7 rounded-xl bg-zinc-900/50 px-6 py-4 backdrop-blur-sm"
          : strip
            ? // Wide enough for a seven-figure score, so the minimap beside it keeps its width.
              "min-w-[300px] justify-end gap-6 px-3 py-1"
            : // Wider for a long score: at a fixed width the ring went out over the edge.
              "min-w-[340px] justify-between gap-6 rounded-lg bg-zinc-900/50 px-7 py-3",
        className,
      )}>
      {full ? (
        // Full screen: score stacked over accuracy, right-aligned next to the ring.
        <div className='flex flex-col items-end'>
          <span className='text-xs font-medium text-zinc-400'>
            {t("success.score")}
          </span>
          <motion.span
            key={score}
            initial={{ scale: 1.08 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
            className='text-5xl font-bold tabular-nums leading-none tracking-tighter text-zinc-100'>
            {score.toLocaleString()}
          </motion.span>
          <span
            title={accuracyHint}
            className={cn(
              "mt-1.5 font-bold tabular-nums leading-none",
              accuracy.kind === "silent" ? "text-sm" : "text-2xl",
              accuracy.color,
            )}>
            {accuracyText}
          </span>
        </div>
      ) : (
        // Labels over their numbers, both pairs on the same two lines — on the strip only read out.
        <div className={cn("grid grid-cols-[auto_auto] items-baseline gap-y-3", strip ? "gap-x-6" : "gap-x-7")}>
          <span className={strip ? "sr-only" : "text-xs font-medium text-zinc-400"}>
            {t("success.score")}
          </span>
          <span className={strip ? "sr-only" : "text-xs font-medium text-zinc-400"}>
            {t("success.accuracy")}
          </span>
          <motion.span
            key={score}
            initial={{ scale: 1.08 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
            title={strip ? t("success.score") : undefined}
            className={cn(
              "origin-left font-teko font-semibold tabular-nums text-zinc-100",
              strip ? "text-4xl" : "text-5xl",
              // After the size: cn() drops a line height that comes before one.
              "leading-[0.6]",
            )}>
            {score.toLocaleString()}
          </motion.span>
          <span
            title={accuracyHint ?? (strip ? t("success.accuracy") : undefined)}
            className={cn(
              // "No notes heard" is a sentence, not a number.
              accuracy.kind === "silent"
                ? "text-sm font-bold"
                : cn("font-teko font-semibold tabular-nums", strip ? "text-[1.6rem]" : "text-[2rem]", "leading-[0.6]"),
              accuracy.color,
            )}>
            {accuracyText}
          </span>
        </div>
      )}

      <div className='relative'>
        <svg
          width={ringPx}
          height={ringPx}
          viewBox='0 0 100 100'
          className='shrink-0'>
          <circle cx='50' cy='50' r={RING_RADIUS} fill='rgba(0,0,0,0.35)' />
          <circle
            cx='50'
            cy='50'
            r={RING_RADIUS}
            fill='none'
            stroke='rgba(255,255,255,0.08)'
            strokeWidth='5'
          />
          <motion.circle
            cx='50'
            cy='50'
            r={RING_RADIUS}
            fill='none'
            stroke={tier.from}
            strokeWidth='5'
            strokeLinecap='round'
            strokeDasharray={RING_CIRCUMFERENCE}
            transform='rotate(-90 50 50)'
            animate={{ strokeDashoffset: ringOffset }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
          />
        </svg>

        <div className='absolute inset-0 flex items-center justify-center'>
          <motion.span
            key={multiplier}
            initial={multiplierRose ? { scale: 1.25 } : false}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
            className={cn(
              "pt-1 font-teko font-semibold leading-none tabular-nums transition-colors duration-base",
              full ? "text-5xl" : strip ? "text-xl leading-none" : "text-4xl",
              multiplier > 1 ? tier.text : "text-zinc-300",
            )}>
            ×{multiplier}
          </motion.span>
        </div>
      </div>
    </div>
  );
};
