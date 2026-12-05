import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import type { RoadPathStop } from "components/RoadPath/RoadPath";
import { RoadPath, roadWaveX } from "components/RoadPath/RoadPath";
import { CourseProgressBar } from "feature/courses/components/CourseProgressBar";
import { BubbleFrame } from "feature/whatNext/components/StepBubble";
import { Check, Trophy } from "lucide-react";

import type { JamUnit } from "../data/jamChecklist";
import { JAM_STEPS, JAM_UNITS } from "../data/jamChecklist";
import { useJamText } from "../hooks/useJamText";
import { isUnitComplete, nextStepId, unitDoneCount } from "../utils/jamProgress";
import { JamStepBubble, LevelPips } from "./JamStepBubble";

/** Where a unit starts: its number, name, what it is about and how far along it is. */
const UnitBanner = ({ unit, order, done }: { unit: JamUnit; order: number; done: readonly number[] }) => {
  const { t, unitTitle, unitAbout } = useJamText();
  const count = unitDoneCount(unit, done);

  return (
    <div className='w-full max-w-md space-y-4 rounded-lg bg-zinc-800 px-5 py-4 text-left'>
      <div className='flex items-start justify-between gap-4'>
        <div className='min-w-0 space-y-1'>
          <p className='text-xs font-medium text-zinc-400'>{t("unit.kicker", { n: order })}</p>
          <p className='text-lg font-bold leading-tight text-zinc-50'>{unitTitle(unit)}</p>
          <p className='text-sm leading-relaxed text-zinc-300'>{unitAbout(unit)}</p>
        </div>
        <span className='shrink-0 text-lg font-bold tabular-nums text-zinc-100'>
          {count}/{unit.steps.length}
        </span>
      </div>
      <CourseProgressBar value={count / unit.steps.length} label={unitTitle(unit)} />
    </div>
  );
};

interface JamPathProps {
  done: readonly number[];
  openStepId: number | null;
  /** The unit whose trophy was just won: its card opens under the trophy. */
  celebrateUnitId: string | null;
  onStepClick: (stepId: number) => void;
  onTick: (stepId: number) => void;
  onUndo: (stepId: number) => void;
  onKeepGoing: () => void;
}

/**
 * The checklist as a Duolingo-style road: units one after another, each
 * starting with its banner and ending with a trophy; inside a unit the steps go
 * from the easiest to the hardest. Nothing is locked — any step can be ticked.
 */
export const JamPath = ({ done, openStepId, celebrateUnitId, onStepClick, onTick, onUndo, onKeepGoing }: JamPathProps) => {
  const { t, stepTitle, unitTitle } = useJamText();
  const next = nextStepId(done);
  const stops: RoadPathStop[] = [];
  let number = 0;

  JAM_UNITS.forEach((unit, unitIndex) => {
    unit.steps.forEach((stepId, i) => {
      number += 1;
      const step = JAM_STEPS[stepId];
      const isDone = done.includes(stepId);
      const isNext = stepId === next;
      const isOpen = stepId === openStepId;
      const index = stops.length;
      stops.push({
        id: `step-${stepId}`,
        tone: isDone ? "done" : isNext ? "current" : "open",
        icon: isDone ? <Check size={28} strokeWidth={3} /> : <span className='text-xl font-bold tabular-nums'>{number}</span>,
        title: stepTitle(step),
        selected: isOpen,
        startLabel: isNext && !isOpen ? t("step.start") : undefined,
        label: (
          <>
            <p className={cn("line-clamp-3 text-xs font-semibold leading-snug", isDone ? "text-zinc-400" : "text-zinc-200")}>
              {stepTitle(step)}
            </p>
            <span className='mt-1.5 flex items-center'>
              <LevelPips level={step.level} />
              <span className='sr-only'>{t(`step.level.${step.level}`)}</span>
            </span>
          </>
        ),
        before: i === 0 ? <UnitBanner unit={unit} order={unitIndex + 1} done={done} /> : undefined,
        after: isOpen ? (
          <JamStepBubble
            step={step}
            number={number}
            unitTitle={unitTitle(unit)}
            done={isDone}
            pointerOffset={roadWaveX(index)}
            onTick={() => onTick(stepId)}
            onUndo={() => onUndo(stepId)}
          />
        ) : undefined,
        onClick: () => onStepClick(stepId),
      });
    });

    const complete = isUnitComplete(unit, done);
    const left = unit.steps.length - unitDoneCount(unit, done);
    const nextUnit = JAM_UNITS[unitIndex + 1];
    stops.push({
      id: `trophy-${unit.id}`,
      tone: complete ? "streak" : "locked",
      icon: <Trophy size={26} />,
      title: unitTitle(unit),
      disabled: true,
      label: (
        <p className={cn("text-xs font-semibold", complete ? "text-orange-300" : "text-zinc-400")}>
          {complete ? t("unit.trophy_done", { n: unitIndex + 1 }) : t("unit.trophy_left", { count: left })}
        </p>
      ),
      after:
        complete && celebrateUnitId === unit.id ? (
          <BubbleFrame pointerOffset={roadWaveX(stops.length)}>
            <div className='space-y-3 py-2'>
              <p className='text-4xl font-bold tabular-nums text-orange-300'>
                {unit.steps.length}/{unit.steps.length}
              </p>
              <p className='text-lg font-bold text-zinc-50'>{t("unit.celebrate_title", { unit: unitTitle(unit) })}</p>
              <p className='text-sm leading-relaxed text-zinc-300'>
                {nextUnit ? t("unit.celebrate_next", { unit: unitTitle(nextUnit) }) : t("unit.celebrate_last")}
              </p>
              <Button className='mt-2' onClick={onKeepGoing}>
                {t("unit.keep_going")}
              </Button>
            </div>
          </BubbleFrame>
        ) : undefined,
      onClick: () => undefined,
    });
  });

  return <RoadPath stops={stops} trail='band' className='gap-[72px] pb-14 pt-6' />;
};
