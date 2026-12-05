import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { StateDot } from "feature/exercisePlan/views/PracticeSession/components/StateDot";
import { BubbleFrame } from "feature/whatNext/components/StepBubble";
import { BookOpen, Check, ExternalLink, Undo2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import type { JamLevel, JamStep } from "../data/jamChecklist";
import { JAM_SOURCES, JAM_STEP_COUNT } from "../data/jamChecklist";
import { useJamText } from "../hooks/useJamText";

/** The lesson and its pictures load only when a player opens one. */
const JamLessonDialog = dynamic(() => import("./JamLessonDialog").then((module) => module.JamLessonDialog), { ssr: false });

/** Three bars, as many lit as the step is hard. */
export const LevelPips = ({ level, className }: { level: JamLevel; className?: string }) => (
  <span aria-hidden className={cn("flex h-3.5 items-end gap-[2px]", className)}>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className={cn("w-[4px] rounded-[1px]", ["h-[7px]", "h-[10px]", "h-[14px]"][i], i < level ? "bg-zinc-400" : "bg-zinc-700")}
      />
    ))}
  </span>
);

interface JamStepBubbleProps {
  step: JamStep;
  /** Its number on the path, from 1. */
  number: number;
  unitTitle: string;
  done: boolean;
  pointerOffset: number;
  onTick: () => void;
  onUndo: () => void;
}

/**
 * A tapped step: what it is about, its lesson, when it counts as done, where
 * it comes from, and the tick. The tick is the player's word — nothing checks it.
 */
export const JamStepBubble = ({ step, number, unitTitle, done, pointerOffset, onTick, onUndo }: JamStepBubbleProps) => {
  const { t, stepTitle, stepAbout, stepDoneWhen } = useJamText();
  const [lessonOpen, setLessonOpen] = useState(false);

  return (
    <BubbleFrame pointerOffset={pointerOffset}>
      <div className='space-y-5 text-left'>
        <div className='flex items-center justify-between gap-3'>
          <span className='flex items-center gap-2 text-xs font-medium text-zinc-400'>
            <span className='tabular-nums'>{t("step.number", { n: number, total: JAM_STEP_COUNT })}</span>
            <span aria-hidden>·</span>
            <LevelPips level={step.level} />
            <span>{t(`step.level.${step.level}`)}</span>
          </span>
          {done && (
            <span className='flex items-center gap-1.5 rounded bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-emerald-300'>
              <StateDot on />
              {t("step.done")}
            </span>
          )}
        </div>

        <div className='space-y-2'>
          <p className='text-xs font-medium text-zinc-400'>{unitTitle}</p>
          <h3 className='text-lg font-bold leading-snug text-zinc-50'>{stepTitle(step)}</h3>
          <p className='text-sm leading-relaxed text-zinc-300'>{stepAbout(step)}</p>
          <Button variant='secondary' size='sm' className='mt-2' onClick={() => setLessonOpen(true)}>
            <BookOpen />
            <span>{t("lesson.open")}</span>
          </Button>
        </div>

        <div className='space-y-1'>
          <p className='text-xs font-semibold text-zinc-400'>{t("step.done_when")}</p>
          <p className='text-sm leading-relaxed text-zinc-100'>{stepDoneWhen(step)}</p>
        </div>

        <div className='space-y-2'>
          <p className='text-xs font-semibold text-zinc-400'>{t("step.source")}</p>
          <div className='flex flex-wrap gap-1.5'>
            {step.sources.map((id) => {
              const source = JAM_SOURCES[id];
              return source.url ? (
                <a
                  key={id}
                  href={source.url}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='inline-flex items-center gap-1.5 rounded bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 outline-none transition-colors hover:bg-zinc-700 hover:text-white focus-visible:ring-1 focus-visible:ring-ring'>
                  {source.label}
                  <ExternalLink className='h-3 w-3 shrink-0' />
                </a>
              ) : (
                <span key={id} className='rounded bg-zinc-800/50 px-2.5 py-1.5 text-xs text-zinc-400'>
                  {source.label}
                </span>
              );
            })}
          </div>
        </div>

        {done ? (
          <div className='flex justify-end'>
            <Button variant='ghost' size='sm' onClick={onUndo}>
              <Undo2 />
              <span>{t("step.undo")}</span>
            </Button>
          </div>
        ) : (
          <Button size='lg' className='w-full' onClick={onTick}>
            <Check />
            <span>{t("step.mark_done")}</span>
          </Button>
        )}
      </div>
      {lessonOpen && (
        <JamLessonDialog
          step={step}
          number={number}
          unitTitle={unitTitle}
          done={done}
          open={lessonOpen}
          onOpenChange={setLessonOpen}
          onTick={onTick}
        />
      )}
    </BubbleFrame>
  );
};
