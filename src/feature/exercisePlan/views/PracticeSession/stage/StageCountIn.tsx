import { cn } from "assets/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { memo } from "react";

import { countInBeatSec } from "../components/CountInOverlay";
import { STAGE_SCORE_BAR, STAGE_SCORE_TEXT } from "./StageScore";

/**
 * The stage's count-in: the count where the score is about to be, in its type,
 * over a bar that runs out with every beat — so counting in turns into playing
 * without anything else on the wall moving. Absolute: the caller places its
 * bottom edge (the same as StageScore's) on the glass.
 */
export const StageCountIn = memo(function StageCountIn({ count, bpm }: { count: number; bpm: number }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          className='pointer-events-none absolute inset-x-0 bottom-6 flex flex-col items-center gap-3'
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}>
          <motion.span
            key={count}
            initial={reduced ? false : { scale: 1.25, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 24 }}
            className={cn("font-teko font-semibold tabular-nums text-zinc-50", STAGE_SCORE_TEXT, "leading-[0.75]")}>
            {count}
          </motion.span>
          <div className='flex h-3.5 items-center'>
            <div className={cn("h-3 overflow-hidden rounded-full bg-white/10", STAGE_SCORE_BAR)}>
              <motion.div
                key={count}
                className='relative h-full rounded-full bg-cyan-400'
                initial={{ width: "100%" }}
                animate={{ width: "0%" }}
                transition={{ duration: countInBeatSec(bpm), ease: "linear" }}>
                {/* The white strip every bar on the wall has. */}
                <span aria-hidden className='light-hide absolute inset-x-1.5 top-[3px] h-[3px] rounded-full bg-white/30' />
              </motion.div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
