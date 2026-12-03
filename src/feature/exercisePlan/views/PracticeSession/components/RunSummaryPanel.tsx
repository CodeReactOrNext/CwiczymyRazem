import { cn } from "assets/lib/utils";
import { CountUp } from "feature/arsenal/components/CaseOpeningModal/CountUp";
import { useTranslation } from "hooks/useTranslation";
import { useState } from "react";

import type { OnTimeTone, PlanRun } from "../utils/planRuns";
import { onTimeTone } from "../utils/planRuns";
import { chartRange, deviationColor, IN_BAND, NoteDeviationChart, SCALES } from "./NoteDeviationChart";

/** The on-time figure in its tone, wherever it stands. */
export const ON_TIME_TEXT: Record<OnTimeTone, string> = {
  good: "text-emerald-400",
  close: "text-amber-400",
  off: "text-orange-400",
};

interface RunNumberProps {
  value: number;
  label: string;
  detail: string;
  className?: string;
  size: "lg" | "md";
}

/** One figure of the run, big, with what it counts under it. */
const RunNumber = ({ value, label, detail, className, size }: RunNumberProps) => (
  <div className='flex min-w-0 flex-col'>
    {/* Teko's digits sit high in their line; the padding centres them. */}
    <span
      className={cn(
        "pt-[0.1em] font-teko font-semibold leading-[0.8] tabular-nums text-zinc-100",
        size === "lg" ? "text-8xl [@media(min-height:601px)_and_(max-height:820px)]:text-7xl shortwide:text-5xl" : "text-6xl [@media(min-height:601px)_and_(max-height:820px)]:text-5xl shortwide:text-4xl",
        className,
      )}>
      <CountUp to={value} delay={0.15} duration={0.8} />%
      <span className='sr-only'>{value}%</span>
    </span>
    <span className={cn("font-bold text-zinc-200", size === "lg" ? "mt-2 text-base shortwide:mt-1 shortwide:text-xs" : "mt-1.5 text-sm shortwide:text-[11px]")}>
      {label}
    </span>
    <span className={cn("text-zinc-400", size === "lg" ? "mt-0.5 text-sm shortwide:text-[10px]" : "text-xs shortwide:hidden")}>
      {detail}
    </span>
  </div>
);

interface RunSummaryProps {
  run: PlanRun;
  /** "side": the figures stacked beside the chart; "top": in a row over it. */
  layout: "side" | "top";
}

/** What the run came to: the share of notes hit, the share on time, and the timing note by note. */
const RunSummary = ({ run, layout }: RunSummaryProps) => {
  const { t } = useTranslation("session");
  const size = layout === "side" ? "lg" : "md";
  return (
    <div
      className={cn(
        "grid min-h-0 w-full items-center duration-slow animate-in fade-in slide-in-from-bottom-3",
        layout === "side"
          ? "grid-cols-1 gap-6 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-8 shortwide:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] shortwide:gap-3"
          : "grid-cols-1 gap-4 shortwide:gap-2",
      )}>
      <div
        className={cn(
          "flex",
          layout === "side" ? "flex-row gap-10 sm:flex-col sm:gap-8 shortwide:flex-col shortwide:gap-3" : "flex-row gap-9 shortwide:gap-5",
        )}>
        <RunNumber
          size={size}
          value={run.accuracy}
          label={t("run_summary.notes_hit")}
          detail={t("run_summary.streak", { count: run.streak })}
        />
        <RunNumber
          size={size}
          value={run.onTimePct}
          className={ON_TIME_TEXT[onTimeTone(run.onTimePct)]}
          label={t("run_summary.on_time")}
          detail={t("run_summary.of_notes", { count: run.timedNotes })}
        />
      </div>
      <div className='min-w-0 rounded-xl bg-zinc-800/40 p-5 shortwide:rounded-lg shortwide:p-2.5'>
        <NoteDeviationChart
          variant='timing'
          notes={run.notes}
          chartClassName={layout === "side" ? "h-[180px] [@media(min-height:601px)_and_(max-height:820px)]:h-[150px]" : "h-[140px] [@media(min-height:601px)_and_(max-height:820px)]:h-[110px]"}
        />
      </div>
    </div>
  );
};

/**
 * Laid over the tab, the way the start gate is: the board stays mounted
 * underneath. Above the tab's own z-20 controls (From the start, the view bar,
 * the cursor), which used to paint through it. Centred only while it fits — a
 * plain justify-center cut the top off on a short screen. On a laptop-height
 * screen ([@media(min-height:601px)_and_(max-height:820px)]) everything steps down a size so it fits
 * without scrolling.
 */
const OVER_TAB = "absolute inset-0 z-30 flex flex-col [justify-content:safe_center] overflow-y-auto p-6 sm:p-8 [@media(min-height:601px)_and_(max-height:820px)]:p-5 shortwide:p-3";

interface RunSummaryPanelProps {
  run: PlanRun;
  /** The ground; the card's own colour unless the screen around it is darker. */
  className?: string;
}

/** The run that just ended, in place of its tab until the player moves on or plays it again. */
export const RunSummaryPanel = ({ run, className }: RunSummaryPanelProps) => (
  <div className={cn(OVER_TAB, "bg-zinc-900", className)}>
    <div className='mx-auto w-full max-w-5xl'>
      <RunSummary run={run} layout='side' />
    </div>
  </div>
);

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

/** Columns of the halfway table: the exercise, its two figures and its timing. */
const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_4.5rem_4.75rem_8.25rem] items-center gap-3.5 px-3.5 shortwide:grid-cols-[minmax(0,1fr)_2.75rem_2.875rem_4rem] shortwide:gap-1.5 shortwide:px-2";

interface PlanHalfwayPanelProps {
  /** Every exercise of the plan, by title. */
  titles: string[];
  /** How many of them are played. */
  done: number;
  /** The runs kept so far, by exercise index. */
  runs: Record<number, PlanRun>;
  className?: string;
}

/**
 * Halfway through a plan: every exercise played so far in one table — notes
 * hit, on time, and a small picture of its timing. A row opens its two figures
 * and full chart beside the table. It stands where the run's own summary would,
 * so the halfway mark costs no extra screen and no extra tap.
 */
export const PlanHalfwayPanel = ({ titles, done, runs, className }: PlanHalfwayPanelProps) => {
  const { t } = useTranslation("session");
  const played = titles.slice(0, done).map((title, index) => ({ title, index, run: runs[index] ?? null }));
  const lastScored = [...played].reverse().find((row) => row.run)?.index ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? lastScored;
  const selectedRun = selected !== null ? runs[selected] : null;
  const left = titles.length - done;

  return (
    <div className={cn(OVER_TAB, "bg-zinc-900", className)}>
      <div className='mx-auto grid w-full max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] shortwide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] shortwide:gap-2.5'>
        <div className='flex min-w-0 flex-col gap-3 duration-slow animate-in fade-in slide-in-from-bottom-3 shortwide:gap-1.5'>
          <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
            <h2 className='text-2xl font-extrabold tracking-tight text-zinc-100 [@media(min-height:601px)_and_(max-height:820px)]:text-xl shortwide:text-base'>
              {t("run_summary.halfway_title", { done, total: titles.length })}
            </h2>
            <span className='text-sm text-zinc-400 shortwide:text-[10px]'>{t("run_summary.halfway_detail", { count: left })}</span>
          </div>
          <div className={cn(ROW_GRID, "mt-1 text-xs font-semibold text-zinc-400 shortwide:mt-0 shortwide:text-[9px]")}>
            <span>{t("run_summary.col_exercise")}</span>
            <span className='text-right'>{t("run_summary.col_accuracy")}</span>
            <span className='text-right'>{t("run_summary.col_on_time")}</span>
            <span>{t("run_summary.col_timing")}</span>
          </div>
          <div className='flex flex-col gap-1 shortwide:gap-0.5'>
            {played.map(({ title, index, run }) => {
              const name = `${index + 1}. ${title}`;
              if (!run) {
                return (
                  <div key={index} className={cn(ROW_GRID, "h-14 rounded-lg bg-zinc-800/40 [@media(min-height:601px)_and_(max-height:820px)]:h-11 shortwide:h-8")}>
                    <span className='truncate text-sm font-bold text-zinc-300 shortwide:text-[11px]'>{name}</span>
                    <span className='col-span-3 text-right text-xs text-zinc-400 shortwide:text-[9px]'>{t("run_summary.not_scored")}</span>
                  </div>
                );
              }
              const isSelected = index === selected;
              return (
                <button
                  key={index}
                  type='button'
                  aria-pressed={isSelected}
                  onClick={() => setPicked(index)}
                  className={cn(
                    ROW_GRID,
                    "h-14 w-full rounded-lg [@media(min-height:601px)_and_(max-height:820px)]:h-11 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring shortwide:h-8",
                    isSelected ? "bg-emerald-500/15" : "bg-zinc-800/40 hover:bg-zinc-700/50",
                  )}>
                  <span className={cn("flex min-w-0 items-center gap-2 text-sm font-bold shortwide:gap-1.5 shortwide:text-[11px]", isSelected ? "text-emerald-100" : "text-zinc-100")}>
                    {isSelected && <span aria-hidden className='h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400' />}
                    <span className='truncate'>{name}</span>
                  </span>
                  <span className='pt-[0.12em] text-right font-teko text-3xl [@media(min-height:601px)_and_(max-height:820px)]:text-2xl font-semibold leading-[0.9] tabular-nums text-zinc-100 shortwide:text-xl'>
                    {run.accuracy}%
                  </span>
                  <span className={cn("pt-[0.12em] text-right font-teko text-3xl [@media(min-height:601px)_and_(max-height:820px)]:text-2xl font-semibold leading-[0.9] tabular-nums shortwide:text-xl", ON_TIME_TEXT[onTimeTone(run.onTimePct)])}>
                    {run.onTimePct}%
                  </span>
                  <MiniTimingDots run={run} />
                </button>
              );
            })}
            {titles.slice(done).map((title, i) => (
              <div key={done + i} className={cn(ROW_GRID, "h-10 [@media(min-height:601px)_and_(max-height:820px)]:h-8 shortwide:h-6")}>
                <span className='truncate text-sm font-semibold text-zinc-500 shortwide:text-[11px]'>{`${done + i + 1}. ${title}`}</span>
                {i === 0 && <span className='col-span-3 text-right text-xs text-zinc-400 shortwide:text-[9px]'>{t("run_summary.next")}</span>}
              </div>
            ))}
          </div>
        </div>
        {selectedRun && (
          <div className='min-w-0 self-center'>
            <RunSummary key={selected} run={selectedRun} layout='top' />
          </div>
        )}
      </div>
    </div>
  );
};
