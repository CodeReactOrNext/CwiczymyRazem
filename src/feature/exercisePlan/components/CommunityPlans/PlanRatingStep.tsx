import { PlanVoteButtons } from "feature/exercisePlan/components/CommunityPlans/PlanVoteButtons";
import { useRatePlan } from "feature/exercisePlan/hooks/usePlanEngagement";
import type {
  CommunityPlanPrompt,
  PlanVote,
  PlanVoteResult,
} from "feature/exercisePlan/types/planStats.types";
import { likedPercent, ratingCount } from "feature/exercisePlan/utils/planStats";
import { displayPlanTitle } from "feature/exercisePlan/utils/planTitle";
import { useTranslation } from "hooks/useTranslation";
import { useState } from "react";

/**
 * The session summary's question after someone else's community plan: was it
 * good? One press of a thumb, which can be taken back; skipping it is just
 * Continue. Only players who played a plan are asked, so the ratings on the
 * Community list come from people who actually used it.
 */
export const PlanRatingStep = ({ prompt }: { prompt: CommunityPlanPrompt }) => {
  const { t } = useTranslation(["session_summary", "practice_hub"]);
  const rate = useRatePlan();
  const [result, setResult] = useState<PlanVoteResult>({
    stats: prompt.stats,
    myVote: prompt.myVote,
  });

  const percent = likedPercent(result.stats);
  const ratingsText = t("practice_hub:community_plans.ratings", {
    count: ratingCount(result.stats),
  });
  const resultLine = !result.myVote
    ? ""
    : percent === null
      ? ratingsText
      : t("practice_hub:community_plans.liked_line", { percent, ratings: ratingsText });

  const handleVote = (vote: PlanVote | null) =>
    rate.mutate({ planId: prompt.planId, vote }, { onSuccess: setResult });

  return (
    <div className='flex w-full max-w-xl flex-col items-center gap-8 text-center shortwide:gap-4'>
      <div className='space-y-3'>
        <h2 className='font-display text-2xl font-extrabold tracking-tight text-zinc-50 sm:text-3xl shortwide:text-xl'>
          {t("session_summary:plan_rating.heading")}
        </h2>
        <p className='text-base text-zinc-200'>
          {displayPlanTitle(prompt.title)}
          {prompt.authorName && (
            <span className='text-zinc-400'>
              {" · "}
              {t("practice_hub:community_plans.by", { name: prompt.authorName })}
            </span>
          )}
        </p>
      </div>
      <PlanVoteButtons
        size='large'
        myVote={result.myVote}
        pendingVote={rate.isPending ? (rate.variables?.vote ?? null) : undefined}
        onVote={handleVote}
      />
      <p aria-live='polite' className='min-h-5 text-sm tabular-nums text-zinc-400'>
        {resultLine}
      </p>
    </div>
  );
};
