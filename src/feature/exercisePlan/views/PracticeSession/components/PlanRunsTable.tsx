import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";

import type { OnTimeTone, PlanRun } from "../utils/planRuns";
import { onTimeTone } from "../utils/planRuns";
import { chartRange, deviationColor, IN_BAND, SCALES } from "./NoteDeviationChart";

/** The on-time figure in its tone, wherever it stands. */
export const ON_TIME_TEXT: Record<OnTimeTone, string> = {
  good: "text-emerald-400",
  close: "text-amber-400",
  off: "text-orange-400",
};

const MINI_W = 132;
const MINI_H = 26;

/** The timing chart shrunk to a row of the table: a dot a note, the green band across the middle. */
const MiniTimingDots = ({ run }: { run: PlanRun }) => {
  const scale = SCALES.timing;
  const values = run.notes.flatMap((note) => (note.timingMs === null ? [] : [note.timingMs]));
  const range = chartRange(values, scale);
  const mid = MINI_H / 2;
  const reach = mid - 2;
  const x = (i: number) => 2 + (values.length > 1 ? (i / (values.length - 1)) * (MINI_W - 4) : (MINI_W - 4) / 2);
  const y = (value: number) => mid - (Math.max(-range, Math.min(range, value)) / range) * reach;
  const band = (scale.band / range) * reach;
  return (
    <svg
      viewBox={`0 0 ${MINI_W} ${MINI_H}`}
      className='block h-[26px] w-[132px] overflow-visible shortwide:h-[13px] shortwide:w-16'
      aria-hidden>
      <rect x={0} y={mid - band} width={MINI_W} height={band * 2} fill={IN_BAND} fillOpacity={0.1} />
      {values.map((value, i) => (
        <circle key={i} cx={x(i)} cy={y(value)} r={1.3} fill={deviationColor(value, scale)} />
      ))}
    </svg>
  );
};

/**
 * Columns of the table: the exercise, its two figures and its timing. Written
 * phone first, since this repo's raw screens switch Tailwind's `max-*` variants
 * off: on a narrow upright screen the name takes a line of its own and the
 * figures sit under it, where four columns would leave the name a few letters;
 * from `sm:` up it is one line. A phone held (or turned) sideways keeps one
 * line too: `shortwide:` wins over the width breakpoints, and on a turned phone
 * the viewport is still the narrow upright one, so it resets everything the
 * narrow layout sets.
 */
const ROW_GRID =
  "grid grid-cols-[3.75rem_4rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 px-3 sm:grid-cols-[minmax(0,1fr)_4.5rem_4.75rem_8.25rem] sm:gap-3.5 sm:px-3.5 shortwide:grid-cols-[minmax(0,1fr)_2.75rem_2.875rem_4rem] shortwide:gap-1.5 shortwide:px-2";
/** The name's cell: a line of its own when the row is narrow. */
const NAME_CELL = "col-span-3 sm:col-span-1 shortwide:col-span-1";
/**
 * The name itself: two lines before it is cut, since a plan's exercises often
 * differ only at the end of the name ("Finger Permutations — 1-3-4-2").
 */
const NAME_TEXT = "line-clamp-2 min-w-0 break-words leading-tight";
/** A figure's cell: under the name it starts at the left, like the name. */
const FIGURE_CELL = "text-left sm:text-right shortwide:text-right";
/** A played row's height; a narrow row grows to its two lines instead. */
const ROW_HEIGHT =
  "min-h-14 py-2.5 sm:py-0 [@media(min-height:601px)_and_(max-height:820px)]:min-h-11 shortwide:min-h-8 shortwide:py-0";
const FIGURE =
  "pt-[0.12em] font-teko text-3xl [@media(min-height:601px)_and_(max-height:820px)]:text-2xl font-semibold leading-[0.9] tabular-nums shortwide:text-xl";

export interface PlanRunsRow {
  key: string;
  /** The exercise as the row names it, numbered by the caller. */
  name: string;
  run: PlanRun | null;
  /** Said in place of the figures where there is no run: not scored, timer only, a score. */
  note?: ReactNode;
  /** Opens with no run of its own — a leaderboard placing. */
  openable?: boolean;
}

interface PlanRunsTableProps {
  rows: PlanRunsRow[];
  /** Exercises still to play, by name: quiet rows under the played ones, the first marked next. */
  upcoming?: string[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  className?: string;
}

/**
 * A plan's exercises in one table — notes hit, on time, and a small picture of
 * the timing. A row with something to show opens it beside the table; the
 * caller decides what that is. Halfway through a plan and in the summary at the
 * end, so both read the same.
 */
export const PlanRunsTable = ({ rows, upcoming = [], selectedKey, onSelect, className }: PlanRunsTableProps) => {
  const { t } = useTranslation("session");
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 shortwide:gap-0.5", className)}>
      <div className={cn(ROW_GRID, "mb-2 text-xs font-semibold text-zinc-400 shortwide:mb-1 shortwide:text-[9px]")}>
        <span className='hidden sm:inline shortwide:inline'>{t("run_summary.col_exercise")}</span>
        <span className={FIGURE_CELL}>{t("run_summary.col_accuracy")}</span>
        <span className={FIGURE_CELL}>{t("run_summary.col_on_time")}</span>
        <span>{t("run_summary.col_timing")}</span>
      </div>
      {rows.map(({ key, name, run, note, openable }) => {
        const isSelected = key === selectedKey;
        const noteCell = (
          <span className={cn("col-span-3 text-xs text-zinc-400 shortwide:text-[9px]", FIGURE_CELL)}>{note}</span>
        );
        if (!run && !openable) {
          return (
            <div key={key} className={cn(ROW_GRID, ROW_HEIGHT, "rounded-lg bg-zinc-800/40")}>
              <span title={name} className={cn(NAME_TEXT, "text-sm font-bold text-zinc-300 shortwide:text-[11px]", NAME_CELL)}>{name}</span>
              {noteCell}
            </div>
          );
        }
        return (
          <button
            key={key}
            type='button'
            aria-pressed={isSelected}
            onClick={() => onSelect(key)}
            className={cn(
              ROW_GRID,
              ROW_HEIGHT,
              "w-full rounded-lg text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              isSelected ? "bg-emerald-500/15" : "bg-zinc-800/40 hover:bg-zinc-700/50",
            )}>
            <span
              className={cn(
                "flex min-w-0 items-center gap-2 text-sm font-bold shortwide:gap-1.5 shortwide:text-[11px]",
                NAME_CELL,
                isSelected ? "text-emerald-100" : "text-zinc-100",
              )}>
              {isSelected && <span aria-hidden className='h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400' />}
              <span title={name} className={NAME_TEXT}>{name}</span>
            </span>
            {run ? (
              <>
                <span className={cn(FIGURE, FIGURE_CELL, "text-zinc-100")}>{run.accuracy}%</span>
                <span className={cn(FIGURE, FIGURE_CELL, ON_TIME_TEXT[onTimeTone(run.onTimePct)])}>{run.onTimePct}%</span>
                <MiniTimingDots run={run} />
              </>
            ) : (
              noteCell
            )}
          </button>
        );
      })}
      {upcoming.map((name, i) => (
        <div key={`upcoming-${i}`} className={cn(ROW_GRID, "min-h-10 [@media(min-height:601px)_and_(max-height:820px)]:min-h-8 shortwide:min-h-6")}>
          <span title={name} className={cn(NAME_TEXT, "text-sm font-semibold text-zinc-500 shortwide:text-[11px]", NAME_CELL)}>{name}</span>
          {i === 0 && (
            <span className={cn("col-span-3 text-xs text-zinc-400 shortwide:text-[9px]", FIGURE_CELL)}>{t("run_summary.next")}</span>
          )}
        </div>
      ))}
    </div>
  );
};
