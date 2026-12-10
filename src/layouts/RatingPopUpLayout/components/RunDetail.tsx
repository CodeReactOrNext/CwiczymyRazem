import { RunSummary } from "feature/exercisePlan/views/PracticeSession/components/RunSummaryPanel";
import { leanLine } from "feature/exercisePlan/views/PracticeSession/components/SessionVerdict";
import type { PlanRun } from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import type { RunLean } from "feature/exercisePlan/views/PracticeSession/utils/runLean";
import {
  barHits,
  weakestMeasure,
} from "feature/exercisePlan/views/PracticeSession/utils/runVerdict";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";

/** Where the run leaned, in the words of the strip it ended on. */
export const LeanLine = ({ lean }: { lean: RunLean }) => {
  const { t } = useTranslation("session");
  const Icon =
    lean.kind === "on_beat"
      ? Check
      : lean.side === "early"
        ? ArrowLeft
        : ArrowRight;
  return (
    <p className='flex items-center gap-2 text-sm text-zinc-300'>
      <Icon className='h-4 w-4 shrink-0' aria-hidden />
      {leanLine(t, lean)}
    </p>
  );
};

interface RunDetailProps {
  run: PlanRun;
  score: number;
  bpm?: number;
}

/**
 * One run opened up, the way the halfway panel opens one: its two figures over
 * its timing, then its tempo and score, where it leaned and the bar that
 * slipped.
 */
export const RunDetail = ({ run, score, bpm }: RunDetailProps) => {
  const { t } = useTranslation("session_summary");
  const weak = weakestMeasure(run.notes);
  const weakBar = weak !== null ? barHits(run.notes, weak) : null;
  return (
    <div className='flex min-w-0 flex-col gap-5 shortwide:gap-2'>
      <RunSummary run={run} layout='top' />
      <div className='flex flex-col gap-2 shortwide:gap-1'>
        <p className='text-sm text-zinc-400 shortwide:text-xs'>
          {bpm !== undefined && `${t("played.bpm", { bpm })} · `}
          {t("played.score_label")} {score.toLocaleString()}
        </p>
        {run.lean && <LeanLine lean={run.lean} />}
        {weak !== null && weakBar && (
          <p className='text-sm font-semibold text-orange-300'>
            {t("played.weak_bar", {
              bar: weak + 1,
              hit: weakBar.hits,
              total: weakBar.total,
            })}
          </p>
        )}
      </div>
    </div>
  );
};
