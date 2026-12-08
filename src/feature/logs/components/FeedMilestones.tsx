import { cn } from "assets/lib/utils";
import AchievementIcon from "feature/achievements/components/AchievementIcon";
import { achievementsMap } from "feature/achievements/data/achievementsData";
import type { AchievementList } from "feature/achievements/types";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";

const BOX_NUMBER = "pt-1 font-teko text-[32px] font-semibold tabular-nums leading-none";

const MilestoneTile = ({
  box,
  boxClassName,
  title,
  subtitle,
}: {
  box: ReactNode;
  boxClassName: string;
  title: string;
  subtitle?: string;
}) => (
  <li className='flex w-full min-w-0 items-center gap-3.5 sm:w-[200px]'>
    <span
      className={cn(
        "flex h-12 min-w-12 shrink-0 items-center justify-center rounded-lg bg-zinc-700/60 px-1",
        boxClassName,
      )}>
      {box}
    </span>
    <span className='min-w-0'>
      <span className='line-clamp-2 text-sm font-semibold leading-snug text-zinc-100'>
        {title}
      </span>
      {subtitle && (
        <span className='mt-0.5 block truncate text-xs text-zinc-400'>
          {subtitle}
        </span>
      )}
    </span>
  </li>
);

interface FeedMilestonesProps {
  /** The level the session reached, when it reached one. */
  level?: number;
  /** The streak milestone it reached, in days. */
  streakDays?: number;
  achievements?: AchievementList[] | null;
}

/**
 * What a session earned beyond its numbers, as one row of tiles: the new level, the streak, the
 * achievements. They used to be three sentences that read like three more sessions.
 */
export const FeedMilestones = ({
  level,
  streakDays,
  achievements,
}: FeedMilestonesProps) => {
  const { t } = useTranslation(["feed", "achievements", "common"]);
  // A log may name an achievement the catalog no longer has.
  const known = (achievements ?? []).filter((id) => achievementsMap.has(id));

  if (level === undefined && !streakDays && known.length === 0) return null;

  return (
    <ul className='flex flex-wrap gap-x-6 gap-y-3'>
      {level !== undefined && (
        <MilestoneTile
          box={level}
          boxClassName={cn(BOX_NUMBER, "text-white")}
          title={t("feed:new_level")}
        />
      )}
      {!!streakDays && (
        <MilestoneTile
          box={streakDays}
          boxClassName={cn(BOX_NUMBER, "bg-orange-500/15 text-orange-400")}
          title={t("feed:days_in_a_row")}
        />
      )}
      {known.map((id) => (
        <MilestoneTile
          key={id}
          box={<AchievementIcon id={id} />}
          boxClassName='text-2xl'
          title={t(`achievements:${id}.title`)}
          subtitle={t("common:logsBox.achievement")}
        />
      ))}
    </ul>
  );
};
