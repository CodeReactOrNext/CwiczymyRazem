import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { localizedText } from "feature/exercisePlan/components/CommunityPlans/communityPlanFormat";
import { CommunityPlanStats } from "feature/exercisePlan/components/CommunityPlans/CommunityPlanStats";
import { useLocalizePlan } from "feature/exercisePlan/hooks/useLocalizedExercises";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { formatBreak, getBreakAfter } from "feature/exercisePlan/utils/planBreaks";
import { displayPlanTitle } from "feature/exercisePlan/utils/planTitle";
import { useTranslation } from "hooks/useTranslation";
import { Clock, Coffee, ListIcon,Music, Play } from "lucide-react";
import { Fragment } from "react";

interface PlanPreviewDialogProps {
  plan: ExercisePlan | null;
  onClose: () => void;
  onOpenPlan: (planId: string) => void;
  isLoading?: boolean;
  /**
   * A plan from the Community tab: its name as the list shows it, its author,
   * and its plays, views and rating. Opening the preview counts as a view.
   */
  community?: boolean;
}

/**
 * Shows what's inside a routine (full description + exercise list) before the
 * player opens it, so similar plans can be compared without starting either.
 */
export const PlanPreviewDialog = ({
  plan,
  onClose,
  onOpenPlan,
  isLoading,
  community = false,
}: PlanPreviewDialogProps) => {
  const { t } = useTranslation(["exercises", "common", "plans", "practice_hub"]);
  const localizePlan = useLocalizePlan();

  const shown = plan ? localizePlan(plan) : null;
  const title = community && shown ? displayPlanTitle(localizedText(shown.title)) : shown?.title;
  const author = community ? plan?.authorUsername : undefined;
  const totalDuration = plan
    ? Math.round(plan.exercises.reduce((acc, ex) => acc + ex.timeInMinutes, 0))
    : 0;

  return (
    <Dialog open={!!plan} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='bg-zinc-950 text-zinc-100'>
        {plan && (
          <>
            <DialogHeader className='space-y-3 pr-10 text-left'>
              <p className='text-xs font-medium text-zinc-500'>
                {author && (
                  <>
                    {t("practice_hub:community_plans.by", { name: author })}
                    {" · "}
                  </>
                )}
                {t(`exercises:categories.${plan.category}` as any)}
                {" · "}
                {t(`exercises:difficulty.${plan.difficulty}` as any)}
              </p>
              <DialogTitle className='text-xl font-bold leading-tight text-zinc-50'>
                {title}
              </DialogTitle>
              <DialogDescription className='text-sm leading-relaxed text-zinc-400'>
                {shown?.description}
              </DialogDescription>
              <div className='flex items-center gap-4 pt-1 text-xs font-medium text-zinc-400'>
                <span className='flex items-center gap-1.5'>
                  <Clock className='h-3.5 w-3.5 text-zinc-500' />
                  {totalDuration} {t("plans:min")}
                </span>
                <span className='flex items-center gap-1.5'>
                  <ListIcon className='h-3.5 w-3.5 text-zinc-500' />
                  {plan.exercises.length}{" "}
                  {plan.exercises.length === 1 ? "exercise" : "exercises"}
                </span>
              </div>
              {community && <CommunityPlanStats plan={plan} />}
            </DialogHeader>

            <ol className='space-y-1.5'>
              {(shown ?? plan).exercises.map((exercise, index) => {
                const breakAfter = getBreakAfter(plan.exercises, index);
                return (
                  <Fragment key={`${exercise.id}-${index}`}>
                    <li className='flex items-center gap-3 rounded-lg bg-zinc-900/60 px-3 py-2.5'>
                      <span className='w-5 shrink-0 text-center text-xs font-semibold text-zinc-500'>
                        {index + 1}
                      </span>
                      <div className='min-w-0 flex-1'>
                        <p className='flex items-center gap-1.5 truncate text-sm font-medium text-zinc-100'>
                          {exercise.songData && (
                            <Music className='h-3.5 w-3.5 shrink-0 text-zinc-500' />
                          )}
                          <span className='truncate'>{exercise.title}</span>
                        </p>
                        <p className='text-xs text-zinc-500'>
                          {t(`exercises:categories.${exercise.category}` as any)}
                        </p>
                      </div>
                      <span className='shrink-0 text-xs font-medium text-zinc-400'>
                        {Math.round(exercise.timeInMinutes)} {t("plans:min")}
                      </span>
                    </li>
                    {breakAfter !== null && (
                      <li className='flex items-center gap-3 px-3 py-1 text-xs font-medium text-zinc-500'>
                        <Coffee className='h-3.5 w-5 shrink-0' aria-hidden />
                        <span className='min-w-0 flex-1'>{t("plans:break.title")}</span>
                        <span className='shrink-0'>
                          {formatBreak(breakAfter, t("plans:min"))}
                        </span>
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ol>

            <DialogFooter className='gap-2 pt-2 sm:space-x-0'>
              <Button
                variant='ghost'
                size='lg'
                onClick={onClose}
                className='text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'>
                {t("plans:close")}
              </Button>
              <Button
                onClick={() => onOpenPlan(plan.id)}
                size='lg'
                loading={isLoading}>
                {/* It drops you straight into the session — not a link out. */}
                <Play className='fill-current' />
                {t("plans:start_plan")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
