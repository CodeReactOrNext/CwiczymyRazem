import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "assets/components/ui/skeleton";
import {
  dailyRunQueryKey,
  fetchDailyRun,
} from "feature/dailyExercise/services/dailyExercise.service";
import type { DailyExerciseEntry } from "feature/dailyExercise/types/dailyExercise.types";
import { openDailyRun } from "feature/dailyExercise/utils/dailyRun";
import {
  chartValues,
  MIN_CHART_POINTS,
  NoteDeviationChart,
} from "feature/exercisePlan/views/PracticeSession/components/NoteDeviationChart";
import { RunNumber } from "feature/exercisePlan/views/PracticeSession/components/RunSummaryPanel";
import { TimingBreakdown } from "feature/exercisePlan/views/PracticeSession/components/TimingBreakdown";
import { useTranslation } from "hooks/useTranslation";
import { RunDetail } from "layouts/RatingPopUpLayout/components/RunDetail";
import { useMemo } from "react";

interface DailyRunCardProps {
  dayKey: string;
  entry: DailyExerciseEntry;
}

/** Holds the card's height while the run loads, so the popup doesn't jump. */
export const DailyRunSkeleton = () => (
  <div className='flex flex-col gap-4'>
    <Skeleton className='h-16 w-48 rounded-lg' />
    <Skeleton className='h-[212px] w-full rounded-lg' />
    <Skeleton className='h-24 w-full rounded-lg' />
  </div>
);

/**
 * A run on the daily board the way its player saw it at the end: the notes
 * hit, the timing note by note and grade by grade, where it leaned.
 */
const DailyRunCard = ({ dayKey, entry }: DailyRunCardProps) => {
  const { t } = useTranslation(["dashboard", "session", "session_summary"]);
  const { data: run, isError } = useQuery({
    queryKey: dailyRunQueryKey(dayKey, entry),
    queryFn: () => fetchDailyRun(dayKey, entry),
    // The key changes with the run, so what is under it never goes out of date.
    staleTime: Infinity,
    retry: 1,
  });
  const opened = useMemo(() => (run ? openDailyRun(run) : null), [run]);

  if (isError) {
    return (
      <p className='text-sm text-zinc-400'>
        {t("dashboard:daily_exercise.run_error")}
      </p>
    );
  }
  if (!run || !opened) return <DailyRunSkeleton />;

  if (opened.timed) {
    return (
      <div className='flex flex-col gap-5'>
        <RunDetail run={opened.timed} score={run.score} bpm={run.bpm} />
        {run.timing && <TimingBreakdown timing={run.timing} bare />}
      </div>
    );
  }

  // No timing to speak of: a bend exercise charts its pitch instead, and what
  // is left has the notes hit and the score.
  const hasPitch =
    chartValues(opened.notes, "intonation").length >= MIN_CHART_POINTS;
  return (
    <div className='flex flex-col gap-4'>
      <RunNumber
        size='md'
        value={run.accuracy}
        label={t("session:run_summary.notes_hit")}
        detail={t("session:run_summary.streak", { count: run.streak })}
      />
      {hasPitch && (
        <div className='rounded-lg bg-zinc-800/40 p-5'>
          <NoteDeviationChart
            variant='intonation'
            notes={opened.notes}
            chartClassName='h-[140px]'
          />
        </div>
      )}
      <p className='text-sm text-zinc-400'>
        {run.bpm !== undefined &&
          `${t("session_summary:played.bpm", { bpm: run.bpm })} · `}
        {t("session_summary:played.score_label")} {run.score.toLocaleString()}
      </p>
    </div>
  );
};

export default DailyRunCard;
