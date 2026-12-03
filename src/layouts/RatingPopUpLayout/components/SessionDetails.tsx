import { cn } from "assets/lib/utils";
import { motion } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";

import type { BreakdownRow } from "../utils/rewardBreakdown";
import { RewardBreakdown } from "./RewardBreakdown";

interface DetailLine {
  key: string;
  label: string;
  value: string;
}

/**
 * One column, under the tile it explains. Side by side the tile above names it;
 * stacked on a narrow phone the tiles are out of line with it, so it names itself.
 */
const Column = ({ title, empty, children }: { title: string; empty?: boolean; children: ReactNode }) => (
  // An empty column still holds its place beside the others, but not a stacked row.
  <section className={cn("flex min-w-0 flex-col gap-3 px-2", empty && "max-sm:hidden")}>
    <h4 className='text-xs font-semibold text-zinc-400 sm:sr-only shortwide:sr-only'>{title}</h4>
    {children}
  </section>
);

const Lines = ({ lines }: { lines: DetailLine[] }) => (
  <ul className='flex flex-col gap-2.5'>
    {lines.map((line) => (
      <li key={line.key} className='flex justify-between gap-4 text-sm'>
        <span className='text-zinc-400'>{line.label}</span>
        <span className='font-semibold tabular-nums text-zinc-200'>{line.value}</span>
      </li>
    ))}
  </ul>
);

/** A breakdown worth showing — one plain line only repeats its headline (see RewardBreakdown). */
const hasRows = (rows: BreakdownRow[]) => rows.length > 1 || (rows[0]?.subs.length ?? 0) > 0;

interface SessionDetailsProps {
  pointRows: BreakdownRow[];
  fameRows: BreakdownRow[];
  time: DetailLine[];
  skills: DetailLine[];
  /** Whether the tiles above have a Fame tile, so the columns line up under them. */
  withFame: boolean;
}

/**
 * Where the numbers came from, quietly, in columns under the tiles they add up
 * to: points, Fame, then time with the skills it went to. Nothing when none of
 * them has parts.
 */
export const SessionDetails = ({ pointRows, fameRows, time, skills, withFame }: SessionDetailsProps) => {
  const { t } = useTranslation("session_summary");
  if (!hasRows(pointRows) && !hasRows(fameRows) && time.length === 0 && skills.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.7, duration: 0.5 }}
      className='w-full text-left'>
      <h3 className='mb-4 px-2 text-xs font-semibold text-zinc-400'>{t("adds_up")}</h3>
      {/* The tiles' own gaps, so each column starts under its tile. */}
      <div className={cn("grid gap-x-2.5 gap-y-7 sm:gap-x-4", withFame ? "sm:grid-cols-3 shortwide:grid-cols-3" : "sm:grid-cols-2 shortwide:grid-cols-2")}>
        <Column title={t("points")} empty={!hasRows(pointRows)}>
          {hasRows(pointRows) && <RewardBreakdown rows={pointRows} delay={0.7} className='mx-0 w-full max-w-none gap-3' />}
        </Column>
        {withFame && (
          <Column title={t("fame")} empty={!hasRows(fameRows)}>
            {hasRows(fameRows) && <RewardBreakdown rows={fameRows} delay={0.8} className='mx-0 w-full max-w-none gap-3' />}
          </Column>
        )}
        <Column title={t("session_time")} empty={time.length === 0 && skills.length === 0}>
          {time.length > 0 && <Lines lines={time} />}
          {skills.length > 0 && (
            <div className={cn("flex flex-col gap-2.5", time.length > 0 && "mt-3")}>
              <span className='text-xs font-semibold text-zinc-400'>{t("skills")}</span>
              <Lines lines={skills} />
            </div>
          )}
        </Column>
      </div>
    </motion.div>
  );
};
