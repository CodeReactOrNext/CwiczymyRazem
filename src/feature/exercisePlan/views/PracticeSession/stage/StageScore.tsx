import { cn } from "assets/lib/utils";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import { memo, useEffect, useRef, useState } from "react";

import { COMBO_PER_MULTIPLIER, getMultiplierTier, MAX_MULTIPLIER, useMultiplierRose } from "../components/MicHud";
import { useNoteScore } from "../contexts/NoteMatchingContext";
import { getAccuracyDisplay } from "../hooks/noteMatchingFeedback";

/** Notes this close together add up into one "+points" instead of flickering one by one. */
const GAIN_MERGE_MS = 450;
/** How long the "+points" stays up after the last of them. */
const GAIN_HOLD_MS = 800;

/**
 * The centred score scales with the room, as the wall cases beside it do: at a
 * fixed size a laptop's "100%" or "×8" stood on a case. Full size from 1920 px.
 * The count-in stands in the same place, at the same size.
 */
export const STAGE_SCORE_TEXT = "text-[clamp(3rem,4.6vw,5.5rem)]";
export const STAGE_SCORE_BAR = "w-[clamp(3.5rem,5vw,6rem)]";

/** The points of a run of notes, added up while they keep coming. */
function useRunningGain(score: number) {
  const last = useRef(score);
  const run = useRef({ points: 0, id: 0, until: 0 });
  const [gain, setGain] = useState<{ points: number; id: number } | null>(null);
  useEffect(() => {
    const points = score - last.current;
    last.current = score;
    if (points <= 0) return undefined;
    const now = performance.now();
    if (now < run.current.until) run.current.points += points;
    else run.current = { points, id: run.current.id + 1, until: 0 };
    run.current.until = now + GAIN_MERGE_MS;
    setGain({ points: run.current.points, id: run.current.id });
    const id = window.setTimeout(() => setGain(null), GAIN_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [score]);
  return gain;
}

/**
 * Stage mode's score: centred over the tab, where the eyes already are. The
 * number counts up instead of jumping; a run of notes adds up into one
 * "+points" that rises into it; the multiplier, on its left, wears its tier's
 * colour over a bar filling toward the next tier; accuracy, on its right, stands
 * over the streak.
 *
 * `split`: a video stands over the tab, and nothing may lie on it — the number
 * goes to the column on its left, the rest to the one on its right.
 */
export const StageScore = memo(function StageScore({ className, split = false }: { className?: string; split?: boolean }) {
  const { t } = useTranslation("session");
  const { gameState, sessionAccuracy, sessionStats } = useNoteScore();
  const { score, combo, multiplier } = gameState;
  const reduced = useReducedMotion();

  const shown = useSpring(score, { stiffness: 150, damping: 26 });
  const shownText = useTransform(shown, (v) => Math.round(v).toLocaleString());
  useEffect(() => {
    if (reduced) shown.jump(score);
    else shown.set(score);
  }, [score, reduced, shown]);

  const gain = useRunningGain(score);
  const tier = getMultiplierTier(multiplier);
  const multiplierRose = useMultiplierRose(multiplier);
  const lit = multiplier > 1;
  const atMax = multiplier >= MAX_MULTIPLIER;
  const toNext = atMax ? 1 : (combo % COMBO_PER_MULTIPLIER) / COMBO_PER_MULTIPLIER;
  const accuracy = getAccuracyDisplay(sessionAccuracy, sessionStats);
  const accuracyText = accuracy.kind === "silent" ? t("hud.no_notes", accuracy.text) : accuracy.text;
  // The numbers either side of the score. After the size: cn() drops a line height that comes before one.
  const sideNumber = cn(
    "font-teko font-semibold tabular-nums",
    split ? "text-[3.25rem]" : "text-[clamp(1.75rem,2.7vw,3.25rem)]",
    "leading-[0.75]",
  );

  const multiplierNumber = (
    <motion.span
      key={multiplier}
      initial={reduced || !multiplierRose ? false : { scale: 1.4, opacity: 0.5 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 16 }}
      className={cn(sideNumber, "origin-right justify-self-end", lit ? tier.text : "text-zinc-400")}>
      ×{multiplier}
    </motion.span>
  );

  // The streak still needed for the next multiplier.
  const multiplierBar = (
    <div
      className={cn(
        "relative h-3 self-center justify-self-end overflow-hidden rounded-full bg-white/10",
        split ? "w-24" : STAGE_SCORE_BAR,
      )}>
      <motion.div
        className='absolute inset-y-0 left-0 rounded-full'
        style={{ backgroundColor: lit ? tier.from : "#71717a" }}
        initial={false}
        animate={{ width: `${Math.max(toNext * 100, 0)}%` }}
        transition={{ type: "spring", stiffness: 240, damping: 30 }}>
        {toNext > 0.15 && (
          <span aria-hidden className='light-hide absolute inset-x-1.5 top-[3px] h-[3px] rounded-full bg-white/30' />
        )}
      </motion.div>
    </div>
  );

  // The run's points, rising into the number from under it.
  const gainMark = (
    <AnimatePresence>
      {gain && (
        <motion.span
          key={gain.id}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className={cn(
            "absolute font-teko font-semibold tabular-nums",
            split ? "text-3xl" : "text-[clamp(1.25rem,1.6vw,1.875rem)]",
            "leading-none",
            lit ? tier.text : "text-zinc-300",
          )}>
          +{gain.points.toLocaleString()}
        </motion.span>
      )}
    </AnimatePresence>
  );

  const scoreBlock = (
    <div className='relative'>
      {/* Beside a video the number stands on the tab: nothing fits under it. */}
      {split && <div className='pointer-events-none absolute inset-x-0 -top-10 flex justify-center'>{gainMark}</div>}
      <motion.span
        className={cn(
          "block font-teko font-semibold tabular-nums text-zinc-50",
          // In the side column a seven-figure score has to fit a quarter of the window.
          split ? "text-[clamp(3rem,5.4vw,5.5rem)]" : STAGE_SCORE_TEXT,
          // After the size: cn() drops a line height that comes before one.
          "leading-[0.75]",
        )}>
        {shownText}
      </motion.span>
    </div>
  );

  const accuracyNumber = (
    <span
      title={accuracy.kind === "value" ? undefined : t(`hud.${accuracy.kind}_hint`, accuracy.hint)}
      className={cn(
        "justify-self-start",
        // "No notes heard" is a sentence, not a number.
        accuracy.kind === "silent" ? "text-sm font-bold leading-none" : sideNumber,
        accuracy.color,
      )}>
      {accuracyText}
    </span>
  );

  const streak = (
    <span className='self-center justify-self-start text-sm leading-none tabular-nums text-zinc-400'>
      {t("hud.streak")} <span className='font-semibold text-zinc-200'>{combo}</span>
    </span>
  );

  if (split) {
    return (
      <div className={cn("flex items-end justify-between", className)}>
        {scoreBlock}
        <div className='grid grid-cols-[auto_auto] items-baseline gap-x-6 gap-y-3'>
          {multiplierNumber}
          {accuracyNumber}
          {multiplierBar}
          {streak}
        </div>
      </div>
    );
  }
  // The three numbers on one line, what each is heading for under it.
  return (
    <div
      className={cn(
        "grid grid-cols-[clamp(4rem,6.6vw,8rem)_auto_clamp(4rem,6.6vw,8rem)] items-baseline justify-center gap-x-[clamp(1rem,2vw,2.5rem)] gap-y-3",
        className,
      )}>
      {multiplierNumber}
      {scoreBlock}
      {accuracyNumber}
      {multiplierBar}
      <div className='pointer-events-none relative flex h-3.5 items-center justify-center self-center'>{gainMark}</div>
      {streak}
    </div>
  );
});
