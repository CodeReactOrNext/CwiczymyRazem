import { Button } from "assets/components/ui/button";
import { useTranslation } from "hooks/useTranslation";
import { RotateCcw, SkipForward } from "lucide-react";
import { memo } from "react";

import { useNoteMatchingContext } from "../contexts/NoteMatchingContext";

/**
 * The strip above the tab while learn mode is on: what the tab is waiting for,
 * how far along the pass is — a bar that fills note by note — and the two ways
 * out of a stuck note: skip it, or start the pass over.
 */
export const LearnModeBar = memo(function LearnModeBar() {
  const { t } = useTranslation("session");
  const { learn } = useNoteMatchingContext();
  if (!learn?.enabled) return null;

  const { stepIndex, totalSteps, passes } = learn;
  const current = Math.min(stepIndex + 1, totalSteps);
  const progress = t("learn.progress", { current, total: totalSteps });
  const played = totalSteps > 0 ? Math.min(1, stepIndex / totalSteps) : 0;

  return (
    <div className='mb-3 rounded-lg bg-zinc-900/40 px-5 py-4'>
      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-3'>
        <div className='min-w-0'>
          <p className='text-sm font-semibold text-zinc-100'>
            {t("learn.title")}
          </p>
          <p className='mt-1 text-xs text-zinc-400'>
            {t("learn.waiting")}
            {passes > 0 && (
              <span className='ml-2 text-emerald-400'>
                {t("learn.passes", { count: passes })}
              </span>
            )}
          </p>
        </div>

        <div className='flex items-center gap-5'>
          <p
            aria-hidden
            className='flex items-baseline gap-1.5 font-teko text-3xl font-semibold tabular-nums leading-none text-zinc-100'>
            {current}
            <span className='text-xl leading-none text-zinc-500'>
              / {totalSteps}
            </span>
          </p>

          <div className='flex items-center gap-2'>
            <Button type='button' variant='ghost' onClick={learn.skip}>
              <SkipForward className='text-zinc-400' />
              {t("learn.skip")}
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              onClick={learn.restart}
              aria-label={t("learn.restart")}
              title={t("learn.restart")}>
              <RotateCcw className='text-zinc-400' />
            </Button>
          </div>
        </div>
      </div>

      <div
        role='progressbar'
        aria-valuemin={0}
        aria-valuemax={totalSteps}
        aria-valuenow={stepIndex}
        aria-valuetext={progress}
        className='relative mt-4 h-3 overflow-hidden rounded-full bg-white/10'>
        <div
          className='absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-[width] duration-base ease-out'
          style={{ width: `${played * 100}%` }}>
          {played > 0.03 && (
            <span
              aria-hidden
              className='light-hide absolute inset-x-1.5 top-[3px] h-[3px] rounded-full bg-white/30'
            />
          )}
        </div>
      </div>
    </div>
  );
});
