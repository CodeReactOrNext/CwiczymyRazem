import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";

/**
 * How a published plan is doing with the community. Kept on the plan document
 * under `stats`, written only by the backend (see lib/exercisePlans/planEngagement):
 * the owner can edit the rest of the plan, never these numbers.
 */
export interface PlanStats {
  /** Finished, scored sessions of the plan by other players — one per player per day. */
  plays: number;
  /** Previews opened by other players — one per player per day. */
  views: number;
  up: number;
  down: number;
}

export type PlanVote = "up" | "down";

/** A plan as the Community tab reads it: the stored plan plus its counters, if any yet. */
export type CommunityPlan = ExercisePlan & { stats?: Partial<PlanStats> };

/** The viewer's standing with a community plan, returned when they open its preview. */
export interface PlanViewerState {
  stats: PlanStats;
  isOwn: boolean;
  /** Only players who finished a session of the plan may rate it, and never its author. */
  canRate: boolean;
  myVote: PlanVote | null;
}

/**
 * Set on a session's report when the session was someone else's community plan:
 * the summary asks the player to rate it.
 */
export interface CommunityPlanPrompt {
  planId: string;
  title: string;
  authorName: string | null;
  myVote: PlanVote | null;
  stats: PlanStats;
}

export interface PlanVoteResult {
  stats: PlanStats;
  myVote: PlanVote | null;
}

export type CommunityPlanSort = "popular" | "top" | "new";
