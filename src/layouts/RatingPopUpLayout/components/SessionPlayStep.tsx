import { cn } from "assets/lib/utils";
import type { ScoredRun } from "feature/exercisePlan/types/exercise.types";
import { NoteDeviationChart } from "feature/exercisePlan/views/PracticeSession/components/NoteDeviationChart";
import { ON_TIME_TEXT, PlanRunsTable } from "feature/exercisePlan/views/PracticeSession/components/PlanRunsTable";
import { RunSummary } from "feature/exercisePlan/views/PracticeSession/components/RunSummaryPanel";
import { leanLine } from "feature/exercisePlan/views/PracticeSession/components/SessionVerdict";
import { TimingBreakdown } from "feature/exercisePlan/views/PracticeSession/components/TimingBreakdown";
import type {
  PlanRun,
  SessionRun,
} from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import { onTimeTone } from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import type { RunLean } from "feature/exercisePlan/views/PracticeSession/utils/runLean";
import {
  barHits,
  weakestMeasure,
} from "feature/exercisePlan/views/PracticeSession/utils/runVerdict";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useState } from "react";

import { RecentRunsCard } from "./RecentRunsCard";
import { SessionLeaderboardCard } from "./SessionLeaderboardCard";

/** One exercise of the session: how it was played, where it stands, or both. */
interface PlayEntry {
  key: string;
  title: string;
  run: PlanRun | null;
  scored: ScoredRun | null;
}

const sameExercise = (played: SessionRun, scored: ScoredRun) =>
  played.exerciseId === scored.exerciseId ||
  played.title === scored.exerciseTitle;

/**
 * The session's exercises in the order they were played, each with its run and
 * its leaderboard entry. A scored run whose exercise isn't among the played
 * ones (a generated exercise, an exam) still gets its own entry.
 *
 * Keyed by place in the plan, since a plan can hold the same exercise twice;
 * the second one is then told apart by its count, "Chromatic warm-up (2)".
 */
export const playEntries = (
  played: SessionRun[],
  scoredRuns: ScoredRun[],
): PlayEntry[] => {
  const seen = new Map<string, number>();
  const entries: PlayEntry[] = played.map((exercise, index) => {
    const count = (seen.get(exercise.title) ?? 0) + 1;
    seen.set(exercise.title, count);
    return {
      key: `played-${index}`,
      title: count > 1 ? `${exercise.title} (${count})` : exercise.title,
      run: exercise.run,
      scored:
        scoredRuns.find((scored) => sameExercise(exercise, scored)) ?? null,
    };
  });
  const leftOver = scoredRuns
    .filter(
      (scored) => !played.some((exercise) => sameExercise(exercise, scored)),
    )
    .map((scored) => ({
      key: `scored-${scored.exerciseId}`,
      title: scored.exerciseTitle,
      run: null,
      scored,
    }));
  return [...entries, ...leftOver];
};

/** Whether the step has anything to show: a timed run or a placing. */
export const hasPlayStep = (played: SessionRun[], scoredRuns: ScoredRun[]) =>
  scoredRuns.length > 0 || played.some((exercise) => exercise.run);

const isOpenable = (entry: PlayEntry) => !!entry.run || !!entry.scored;

/** The cards of this step share one inset, so their text keeps a line. */
const CARD = "rounded-lg bg-zinc-800/40 p-7 md:p-8 shortwide:p-4";

/** One of the run's two figures, in Teko, as over the tab in the session. */
const Figure = ({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) => (
  <div className='min-w-0'>
    <div
      className={cn(
        "pt-[0.1em] font-teko text-7xl font-semibold tabular-nums leading-[0.8] text-zinc-100 shortwide:text-5xl",
        className,
      )}>
      {value}
    </div>
    <div className='mt-2 text-sm font-bold text-zinc-200 shortwide:mt-1 shortwide:text-xs'>
      {label}
    </div>
  </div>
);

/** Where the run leaned, in the words of the strip it ended on. */
const LeanLine = ({ lean }: { lean: RunLean }) => {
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

interface RunPaneProps {
  title: string;
  run: PlanRun;
  scored: ScoredRun | null;
  /** Alone on its row: the figures beside a taller chart, not over a long flat one. */
  wide: boolean;
}

/** How the run went: its two figures, the bar that slipped, its lean, its timing grade by grade and note by note. */
const RunPane = ({ title, run, scored, wide }: RunPaneProps) => {
  const { t } = useTranslation("session_summary");
  const weak = weakestMeasure(run.notes);
  const weakBar = weak !== null ? barHits(run.notes, weak) : null;
  return (
    <div
      className={cn(
        CARD,
        "flex min-w-0 flex-col gap-6 shortwide:gap-3",
        wide &&
          "lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:gap-10",
      )}>
      <div className='flex min-w-0 flex-col gap-5 shortwide:gap-3'>
        <div className='flex items-baseline justify-between gap-3'>
          <p className='min-w-0 truncate text-base font-bold text-zinc-100'>
            {title}
          </p>
          {scored?.bpm !== undefined && (
            <span className='shrink-0 text-sm text-zinc-400'>
              {t("played.bpm", { bpm: scored.bpm })}
            </span>
          )}
        </div>
        <div className='flex flex-wrap items-end gap-x-11 gap-y-4 shortwide:gap-x-6'>
          <Figure value={`${run.accuracy}%`} label={t("played.notes_hit")} />
          <Figure
            value={`${run.onTimePct}%`}
            label={t("played.on_time")}
            className={ON_TIME_TEXT[onTimeTone(run.onTimePct)]}
          />
        </div>
        <p className='-mt-1 text-sm text-zinc-400'>
          {t("played.streak_score", {
            count: run.streak,
            score: (scored?.score ?? run.score).toLocaleString(),
          })}
        </p>
        {weak !== null && weakBar && (
          <p className='text-sm font-semibold text-orange-300'>
            {t("played.weak_bar", {
              bar: weak + 1,
              hit: weakBar.hits,
              total: weakBar.total,
            })}
          </p>
        )}
        {run.lean && <LeanLine lean={run.lean} />}
        {run.timing && <TimingBreakdown timing={run.timing} bare />}
      </div>
      <div className='min-w-0'>
        <NoteDeviationChart
          variant='timing'
          notes={run.notes}
          chartClassName={wide ? "lg:h-[210px]" : undefined}
        />
      </div>
    </div>
  );
};

interface RunDetailProps {
  run: PlanRun;
  scored: ScoredRun | null;
}

/**
 * The run picked in the table, the way the halfway panel opens one: its two
 * figures over its timing, then its tempo and score, where it leaned and the
 * bar that slipped.
 */
const RunDetail = ({ run, scored }: RunDetailProps) => {
  const { t } = useTranslation("session_summary");
  const weak = weakestMeasure(run.notes);
  const weakBar = weak !== null ? barHits(run.notes, weak) : null;
  const score = (scored?.score ?? run.score).toLocaleString();
  return (
    <div className='flex min-w-0 flex-col gap-5 shortwide:gap-2'>
      <RunSummary run={run} layout='top' />
      <div className='flex flex-col gap-2 shortwide:gap-1'>
        <p className='text-sm text-zinc-400 shortwide:text-xs'>
          {scored?.bpm !== undefined && `${t("played.bpm", { bpm: scored.bpm })} · `}
          {t("played.score_label")} {score}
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

interface SessionPlayStepProps {
  /** The session's exercises as played, in order. */
  played: SessionRun[];
  /** The ones that went on a leaderboard. */
  scoredRuns: ScoredRun[];
}

/**
 * The summary's second step, "How you played". A session of several exercises
 * opens on the table the halfway panel shows — every exercise with its figures
 * and a small picture of its timing — and the row picked opens beside it, with
 * where it stands and how it has gone lately underneath. A single exercise
 * needs no table: its figures and timing on the left, the rest on the right.
 */
export const SessionPlayStep = ({
  played,
  scoredRuns,
}: SessionPlayStepProps) => {
  const { t } = useTranslation("session_summary");
  const entries = playEntries(played, scoredRuns);
  const openable = entries.filter(isOpenable);
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const selected =
    openable.find((entry) => entry.key === pickedKey) ?? openable[0] ?? null;
  if (!selected) return null;

  const scoredRunsOf = selected.scored ? [selected.scored] : [];
  const heading = (
    <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
      <h2 className='font-display text-2xl font-extrabold tracking-tight text-zinc-50 shortwide:text-xl sm:text-3xl'>
        {t("played.title")}
      </h2>
      {entries.length > 1 && (
        <span className='text-sm text-zinc-400'>
          {t("played.scored", {
            count: openable.length,
            total: entries.length,
          })}
        </span>
      )}
    </div>
  );

  if (entries.length === 1) {
    return (
      <div className='flex w-full flex-col gap-5 shortwide:gap-3'>
        {heading}
        {/* Either side can have nothing to show, and the other then takes the row. */}
        <div className='flex w-full flex-col items-stretch gap-4 duration-slow animate-in fade-in shortwide:flex-row lg:flex-row'>
          {selected.run && (
            <div className='min-w-0 shortwide:flex-[1.1] lg:flex-[1.1]'>
              <RunPane
                title={selected.title}
                run={selected.run}
                scored={selected.scored}
                wide={scoredRunsOf.length === 0}
              />
            </div>
          )}
          {scoredRunsOf.length > 0 && (
            <div className='flex min-w-0 flex-col gap-4 shortwide:flex-1 lg:flex-1'>
              {/* The pane beside it names the exercise already. */}
              <SessionLeaderboardCard
                runs={scoredRunsOf}
                untitled={!!selected.run}
              />
              <RecentRunsCard runs={scoredRunsOf} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className='flex w-full flex-col gap-5 shortwide:gap-3'>
      {heading}
      <div className='grid w-full items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] shortwide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] shortwide:gap-3'>
        <PlanRunsTable
          rows={entries.map((entry, index) => ({
            key: entry.key,
            name: `${index + 1}. ${entry.title}`,
            run: entry.run,
            openable: !!entry.scored,
            note: entry.run ? undefined : entry.scored ? (
              // Only a placing: its score in words, not a big number beside the percentages.
              <span className='text-sm font-semibold tabular-nums text-zinc-200 shortwide:text-[11px]'>
                <span className='font-medium text-zinc-400'>
                  {t("played.score_label")}{" "}
                </span>
                {entry.scored.score.toLocaleString()}
              </span>
            ) : (
              t("played.timer_only")
            ),
          }))}
          selectedKey={selected.key}
          onSelect={setPickedKey}
        />
        <div
          key={selected.key}
          className='flex min-w-0 flex-col gap-4 self-center duration-slow animate-in fade-in'>
          {selected.run ? (
            <RunDetail run={selected.run} scored={selected.scored} />
          ) : (
            // A placing with no run of its own: the standings take its place.
            <>
              <SessionLeaderboardCard runs={scoredRunsOf} />
              <RecentRunsCard runs={scoredRunsOf} />
            </>
          )}
        </div>
      </div>

      {/* Where the run picked stands, under the table; either card can be
          missing, and the other then takes the row. */}
      {selected.run && scoredRunsOf.length > 0 && (
        <div
          key={`${selected.key}-standing`}
          className='flex w-full flex-col gap-4 duration-slow animate-in fade-in shortwide:flex-row lg:flex-row'>
          <SessionLeaderboardCard
            runs={scoredRunsOf}
            untitled
            className='min-w-0 shortwide:flex-1 lg:flex-1'
          />
          <RecentRunsCard
            runs={scoredRunsOf}
            className='min-w-0 shortwide:flex-1 lg:flex-1'
          />
        </div>
      )}
    </div>
  );
};
