import { cn } from "assets/lib/utils";
import { PlanVoteButtons } from "feature/exercisePlan/components/CommunityPlans/PlanVoteButtons";
import { usePlanViewerState, useRatePlan } from "feature/exercisePlan/hooks/usePlanEngagement";
import type { CommunityPlan } from "feature/exercisePlan/types/planStats.types";
import { likedPercent, ratingCount, readPlanStats } from "feature/exercisePlan/utils/planStats";
import { useTranslation } from "hooks/useTranslation";
import { useIntlLocale } from "lib/i18n/dateLocale";

const Figure = ({
  value,
  label,
  strong = false,
}: {
  value: string;
  label: string;
  strong?: boolean;
}) => (
  <div>
    <div
      className={cn(
        "font-teko text-3xl font-semibold leading-none tabular-nums",
        strong ? "text-zinc-50" : "text-zinc-300",
      )}>
      {value}
    </div>
    <div className='mt-1 text-xs font-medium text-zinc-400'>{label}</div>
  </div>
);

/**
 * Plays, views and the thumbs-up share in a community plan's preview. Opening
 * the preview is what counts the view; a player who has played the plan gets
 * their own two thumbs beside the numbers.
 */
export const CommunityPlanStats = ({ plan }: { plan: CommunityPlan }) => {
  const { t } = useTranslation("practice_hub");
  const numberLocale = useIntlLocale();
  const { data: viewer } = usePlanViewerState(plan.id);
  const rate = useRatePlan();

  const stats = viewer?.stats ?? readPlanStats(plan.stats);
  const percent = likedPercent(stats);
  const ratings = ratingCount(stats);
  const ratingsText =
    ratings === 0
      ? t("community_plans.no_ratings")
      : t("community_plans.ratings", { count: ratings });

  return (
    <div className='flex flex-wrap items-end gap-x-8 gap-y-4 pt-2'>
      <Figure
        value={stats.plays.toLocaleString(numberLocale)}
        label={t("community_plans.plays_label")}
        strong
      />
      <Figure
        value={stats.views.toLocaleString(numberLocale)}
        label={t("community_plans.views_label")}
      />
      <Figure
        value={percent === null ? "–" : `${percent}%`}
        label={
          percent === null
            ? ratingsText
            : `${t("community_plans.liked_label")} · ${ratingsText}`
        }
      />
      {viewer?.canRate && (
        <div className='flex items-center gap-2 sm:ml-auto'>
          <span className='text-xs font-medium text-zinc-400'>
            {t("community_plans.your_rating")}
          </span>
          <PlanVoteButtons
            myVote={viewer.myVote}
            pendingVote={rate.isPending ? (rate.variables?.vote ?? null) : undefined}
            onVote={(vote) => rate.mutate({ planId: plan.id, vote })}
          />
        </div>
      )}
    </div>
  );
};
