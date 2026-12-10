import { cn } from "assets/lib/utils";
import { CountUp } from "feature/arsenal/components/CaseOpeningModal/CountUp";
import { useTranslation } from "hooks/useTranslation";
import { useState } from "react";

import type { PlanRun } from "../utils/planRuns";
import { onTimeTone } from "../utils/planRuns";
import { NoteDeviationChart } from "./NoteDeviationChart";
import { ON_TIME_TEXT, PlanRunsTable } from "./PlanRunsTable";

interface RunNumberProps {
  value: number;
  label: string;
  detail: string;
  className?: string;
  size: "lg" | "md";
}

/** One figure of the run, big, with what it counts under it. */
export const RunNumber = ({ value, label, detail, className, size }: RunNumberProps) => (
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
export const RunSummary = ({ run, layout }: RunSummaryProps) => {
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
 * hit, on time, and a small picture of its timing (PlanRunsTable, the same the
 * session summary ends on). A row opens its two figures and full chart beside
 * the table. It stands where the run's own summary would, so the halfway mark
 * costs no extra screen and no extra tap.
 */
export const PlanHalfwayPanel = ({ titles, done, runs, className }: PlanHalfwayPanelProps) => {
  const { t } = useTranslation("session");
  const lastScored = titles.slice(0, done).reduce<number | null>((last, _, index) => (runs[index] ? index : last), null);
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
          <PlanRunsTable
            className='mt-1 shortwide:mt-0'
            rows={titles.slice(0, done).map((title, index) => ({
              key: String(index),
              name: `${index + 1}. ${title}`,
              run: runs[index] ?? null,
              note: t("run_summary.not_scored"),
            }))}
            upcoming={titles.slice(done).map((title, i) => `${done + i + 1}. ${title}`)}
            selectedKey={selected !== null ? String(selected) : null}
            onSelect={(key) => setPicked(Number(key))}
          />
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
