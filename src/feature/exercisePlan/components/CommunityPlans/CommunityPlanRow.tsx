import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { getPlanBadge } from "feature/exercisePlan/components/PlanCard";
import type {
  CommunityPlan,
  CommunityPlanSort,
} from "feature/exercisePlan/types/planStats.types";
import { likedPercent, ratingCount, readPlanStats } from "feature/exercisePlan/utils/planStats";
import { placeKeyClass } from "feature/leadboard/components/rankRowStyles";
import { useTranslation } from "hooks/useTranslation";
import { ArrowRight, ThumbsUp } from "lucide-react";

/**
 * Column tracks of the wide row, shared with the header above the list so each
 * label sits over its numbers: place, (icon), plan, (length), plays, rating,
 * Start. The icon and the length only have room from `lg` up.
 */
export const COMMUNITY_ROW_GRID =
  "md:grid-cols-[2.5rem_minmax(0,1fr)_5.5rem_6.5rem_6.5rem] lg:grid-cols-[2.5rem_2.25rem_minmax(0,1fr)_4.5rem_6rem_6.5rem_6.5rem]";

export interface CommunityPlanRowData {
  plan: CommunityPlan;
  place: number;
  /** The name as the list shows it (see displayPlanTitle). */
  title: string;
  isMine: boolean;
  authorName: string;
  categoryLabel: string;
  minutes: number;
  /** "3 months ago"; null for a plan with no date. */
  age: string | null;
}

interface CommunityPlanRowProps {
  row: CommunityPlanRowData;
  sort: CommunityPlanSort;
  onPreview: () => void;
  onStart: () => void;
  isLoading: boolean;
  numberLocale?: string;
}

/**
 * One plan on the Community list, read like a leaderboard row: the place, the
 * plan, and the numbers the list is sorted by. The whole row opens the preview
 * (the name's button stretches over it); Start sits above that and starts the
 * session straight away. A phone gets one line: place, name, plays.
 */
export const CommunityPlanRow = ({
  row,
  sort,
  onPreview,
  onStart,
  isLoading,
  numberLocale,
}: CommunityPlanRowProps) => {
  const { t } = useTranslation(["practice_hub", "common"]);
  const { plan, place, title, isMine } = row;

  const stats = readPlanStats(plan.stats);
  const percent = likedPercent(stats);
  const ratings = ratingCount(stats);
  const { Icon, tile } = getPlanBadge(plan);

  const plays = stats.plays.toLocaleString(numberLocale);
  const ratingText = percent === null ? "–" : `${percent}%`;
  const ratingsText =
    ratings === 0
      ? t("community_plans.no_ratings")
      : t("community_plans.ratings", { count: ratings });
  const author = isMine ? t("community_plans.you") : row.authorName;
  const length = t("community_plans.min", { count: row.minutes });
  const meta = [author, row.categoryLabel, row.age].filter(Boolean).join(" · ");

  // The column the list is sorted by is the brighter one.
  const playsTone = sort === "popular" ? "text-zinc-50" : "text-zinc-300";
  const ratingTone = sort === "top" ? "text-zinc-50" : "text-zinc-300";

  const nameButton = (className: string) => (
    <button
      type='button'
      onClick={onPreview}
      className={cn(
        "block w-full truncate text-left font-semibold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-1 focus-visible:after:ring-ring",
        isMine ? "text-cyan-300" : "text-zinc-100",
        className,
      )}>
      {title}
    </button>
  );

  return (
    <li
      className={cn(
        "relative rounded-lg transition-background",
        isMine
          ? "light-tint bg-cyan-400/[0.08] hover:bg-cyan-400/[0.12]"
          : "bg-zinc-900/40 hover:bg-zinc-800/50",
      )}>
      {/* Phone: one line, the numbers on the right. Start is in the preview. */}
      <div className='flex items-center gap-3 px-3 py-3 md:hidden'>
        <span translate='no' className={cn("h-7 w-8 text-xl", placeKeyClass(place, isMine, false))}>
          {place}
        </span>
        <div className='min-w-0 flex-1'>
          {nameButton("text-sm")}
          <p className='mt-0.5 truncate text-xs text-zinc-400'>
            {author ? `${author} · ${length}` : length}
          </p>
        </div>
        <div className='flex shrink-0 flex-col items-end gap-0.5'>
          <span className={cn("font-teko text-2xl font-semibold leading-none tabular-nums", playsTone)}>
            {plays}
          </span>
          <span className={cn("flex items-center gap-1 text-[11px] font-semibold tabular-nums", ratingTone)}>
            <ThumbsUp className='h-3 w-3' aria-hidden />
            {ratingText}
          </span>
        </div>
      </div>

      {/* Wide: fixed column tracks, the labels live once in the header above. */}
      <div className={cn("hidden items-center gap-4 px-4 py-3 md:grid", COMMUNITY_ROW_GRID)}>
        <span translate='no' className={cn("h-8 w-9 text-2xl", placeKeyClass(place, isMine, false))}>
          {place}
        </span>
        <span className={cn("hidden h-9 w-9 items-center justify-center rounded lg:flex", tile)}>
          <Icon className='h-4 w-4' />
        </span>
        <div className='min-w-0'>
          {nameButton("text-[15px]")}
          <p className='mt-1 truncate text-xs text-zinc-400'>{meta}</p>
        </div>
        <span className='hidden text-right text-sm font-medium tabular-nums text-zinc-300 lg:block'>
          {length}
        </span>
        <div className='text-right'>
          <div className={cn("font-teko text-[1.75rem] font-semibold leading-none tabular-nums", playsTone)}>
            {plays}
          </div>
          <div className='mt-0.5 truncate text-[11px] tabular-nums text-zinc-400'>
            {t("community_plans.views", { count: stats.views })}
          </div>
        </div>
        <div className='text-right'>
          <div className={cn("inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums", ratingTone)}>
            <ThumbsUp className='h-3.5 w-3.5' aria-hidden />
            {ratingText}
          </div>
          <div className='mt-0.5 truncate text-[11px] text-zinc-400'>{ratingsText}</div>
        </div>
        {/* Above the name's stretched button, or the click would open the preview. */}
        <Button
          type='button'
          variant='subtle'
          className='relative z-10 justify-self-end gap-1.5 text-zinc-100'
          onClick={onStart}
          loading={isLoading}>
          {t("common:start")}
          {!isLoading && <ArrowRight />}
        </Button>
      </div>
    </li>
  );
};
