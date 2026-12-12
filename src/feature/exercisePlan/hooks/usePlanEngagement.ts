import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { publicPlansQueryKey } from "feature/exercisePlan/hooks/useExercisePlans";
import { ratePlan, recordPlanView } from "feature/exercisePlan/services/planEngagement.service";
import type {
  CommunityPlan,
  PlanViewerState,
  PlanVote,
} from "feature/exercisePlan/types/planStats.types";
import { withPlanStats } from "feature/exercisePlan/utils/planStats";

export const planViewerQueryKey = (planId: string) => ["plan-viewer", planId];

/**
 * The viewer's standing with a community plan, read when its preview opens.
 * Reading it is what counts the view, so it is fetched once per preview and
 * never refetched behind the player's back (the server counts a player once a
 * day anyway). The list picks up the fresh counters at the same time.
 */
export const usePlanViewerState = (planId: string | null) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: planViewerQueryKey(planId ?? ""),
    queryFn: async () => {
      const state = await recordPlanView(planId as string);
      queryClient.setQueryData<CommunityPlan[]>(publicPlansQueryKey, (plans) =>
        withPlanStats(plans, planId as string, state.stats),
      );
      return state;
    },
    enabled: !!planId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
};

/** Rates a played community plan and carries the new counters to the preview and the list. */
export const useRatePlan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ planId, vote }: { planId: string; vote: PlanVote | null }) =>
      ratePlan(planId, vote),
    onSuccess: (result, { planId }) => {
      queryClient.setQueryData<PlanViewerState>(planViewerQueryKey(planId), (state) =>
        state ? { ...state, stats: result.stats, myVote: result.myVote } : state,
      );
      queryClient.setQueryData<CommunityPlan[]>(publicPlansQueryKey, (plans) =>
        withPlanStats(plans, planId, result.stats),
      );
    },
  });
};
