import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "assets/components/ui/dialog";
import { Skeleton } from "assets/components/ui/skeleton";
import { StateDot } from "feature/exercisePlan/views/PracticeSession/components/StateDot";
import { useTranslation } from "hooks/useTranslation";
import type { AppLocale } from "lib/i18n/locales";
import { Check } from "lucide-react";

import type { JamStep } from "../data/jamChecklist";
import { JAM_STEP_COUNT } from "../data/jamChecklist";
import { JAM_LESSON_FIGURES } from "../data/lessons/lessonFigures";
import type { JamLessons } from "../data/lessons/lessonTypes";
import { useJamText } from "../hooks/useJamText";
import { JamLessonFigure } from "./JamLessonFigure";
import { LevelPips } from "./JamStepBubble";

/** Lessons are long, so each language is its own chunk; a language without them reads English. */
const LESSONS: Partial<Record<AppLocale, () => Promise<{ JAM_LESSONS: JamLessons }>>> = {
  pl: () => import("../data/lessons/pl"),
};
const loadLessons = (locale: AppLocale) =>
  (LESSONS[locale] ?? (() => import("../data/lessons/en")))().then((module) => module.JAM_LESSONS);

const Heading = ({ children }: { children: string }) => (
  <h3 className='text-base font-semibold text-zinc-100'>{children}</h3>
);

interface JamLessonDialogProps {
  step: JamStep;
  /** Its number on the path, from 1. */
  number: number;
  unitTitle: string;
  done: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTick: () => void;
}

/**
 * A step's lesson: the picture, what the step is really about, how to practise
 * it over your own track, what you should hear and where players go wrong —
 * then the step's "done when" and its tick.
 */
export const JamLessonDialog = ({ step, number, unitTitle, done, open, onOpenChange, onTick }: JamLessonDialogProps) => {
  const { t, stepTitle, stepAbout, stepDoneWhen } = useJamText();
  const { i18n } = useTranslation("jam");
  const { data: lessons } = useQuery({
    queryKey: ["jamLessons", i18n.language],
    queryFn: () => loadLessons(i18n.language),
    staleTime: Infinity,
    enabled: open,
  });
  const lesson = lessons?.[step.id];
  const figure = JAM_LESSON_FIGURES[step.id];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-2xl sm:overflow-y-auto'>
        <div className='space-y-8'>
          <div className='space-y-3 pr-8'>
            <p className='flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-400'>
              <span>{unitTitle}</span>
              <span aria-hidden>·</span>
              <span className='tabular-nums'>{t("step.number", { n: number, total: JAM_STEP_COUNT })}</span>
              <span aria-hidden>·</span>
              <LevelPips level={step.level} />
              <span>{t(`step.level.${step.level}`)}</span>
            </p>
            <DialogTitle className='text-2xl font-bold leading-tight text-zinc-50'>{stepTitle(step)}</DialogTitle>
            <DialogDescription className='text-base leading-relaxed text-zinc-300'>{stepAbout(step)}</DialogDescription>
          </div>

          {figure && (
            <figure className='space-y-4 rounded-lg bg-zinc-900 p-5'>
              <JamLessonFigure figure={figure} words={lesson?.fig} />
              {lesson ? (
                <figcaption className='text-sm leading-relaxed text-zinc-400'>{lesson.caption}</figcaption>
              ) : (
                <Skeleton className='h-4 w-3/4' />
              )}
            </figure>
          )}

          {lesson ? (
            <>
              <section className='space-y-3'>
                <Heading>{t("lesson.idea")}</Heading>
                {lesson.idea.map((paragraph) => (
                  <p key={paragraph} className='text-[15px] leading-relaxed text-zinc-300'>
                    {paragraph}
                  </p>
                ))}
              </section>

              <section className='space-y-4'>
                <Heading>{t("lesson.how_to")}</Heading>
                <ol className='space-y-3'>
                  {lesson.howTo.map((item, i) => (
                    <li key={item} className='flex gap-3'>
                      <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold tabular-nums text-zinc-200'>
                        {i + 1}
                      </span>
                      <span className='text-[15px] leading-relaxed text-zinc-300'>{item}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className='space-y-2 rounded-lg bg-zinc-800/50 px-5 py-4'>
                <Heading>{t("lesson.listen_for")}</Heading>
                <p className='text-[15px] leading-relaxed text-zinc-200'>{lesson.listenFor}</p>
              </section>

              <section className='space-y-3'>
                <Heading>{t("lesson.traps")}</Heading>
                <ul className='space-y-2.5'>
                  {lesson.traps.map((trap) => (
                    <li key={trap} className='flex gap-3 text-[15px] leading-relaxed text-zinc-300'>
                      <span aria-hidden className='mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400' />
                      <span>{trap}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <div className='space-y-3' aria-label={t("lesson.loading")}>
              <Skeleton className='h-4 w-full' />
              <Skeleton className='h-4 w-11/12' />
              <Skeleton className='h-4 w-4/5' />
            </div>
          )}

          <div className='space-y-1 rounded-lg bg-zinc-800/60 px-5 py-4'>
            <p className='text-xs font-semibold text-zinc-400'>{t("step.done_when")}</p>
            <p className='text-[15px] leading-relaxed text-zinc-100'>{stepDoneWhen(step)}</p>
          </div>

          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Button variant='ghost' onClick={() => onOpenChange(false)}>
              {t("lesson.close")}
            </Button>
            {done ? (
              <span className='flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 text-sm font-semibold text-emerald-300'>
                <StateDot on />
                {t("step.done")}
              </span>
            ) : (
              <Button
                onClick={() => {
                  onOpenChange(false);
                  onTick();
                }}>
                <Check />
                <span>{t("step.mark_done")}</span>
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
