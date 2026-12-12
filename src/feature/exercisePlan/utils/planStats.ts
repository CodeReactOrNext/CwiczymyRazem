import type {
  CommunityPlan,
  CommunityPlanSort,
  PlanStats,
  PlanVote,
} from "feature/exercisePlan/types/planStats.types";

export const EMPTY_PLAN_STATS: PlanStats = { plays: 0, views: 0, up: 0, down: 0 };

/** Below this many ratings a percent says more about luck than about the plan. */
export const MIN_RATINGS_FOR_PERCENT = 3;

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

/** The counters of a stored plan, whatever shape (or absence) they come in. */
export const readPlanStats = (raw: unknown): PlanStats => {
  const stats =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    plays: count(stats.plays),
    views: count(stats.views),
    up: count(stats.up),
    down: count(stats.down),
  };
};

export const isPlanVote = (value: unknown): value is PlanVote =>
  value === "up" || value === "down";

/** How the up/down counters move when a player's vote goes from `previous` to `next`. */
export const voteDelta = (previous: PlanVote | null, next: PlanVote | null) => ({
  up: (next === "up" ? 1 : 0) - (previous === "up" ? 1 : 0),
  down: (next === "down" ? 1 : 0) - (previous === "down" ? 1 : 0),
});

export const applyVote = (
  stats: PlanStats,
  previous: PlanVote | null,
  next: PlanVote | null,
): PlanStats => {
  const delta = voteDelta(previous, next);
  return {
    ...stats,
    up: Math.max(0, stats.up + delta.up),
    down: Math.max(0, stats.down + delta.down),
  };
};

export const ratingCount = (stats: PlanStats): number => stats.up + stats.down;

/** Share of thumbs up, or null while there are too few ratings for a percent to mean anything. */
export const likedPercent = (stats: PlanStats): number | null => {
  const ratings = ratingCount(stats);
  return ratings >= MIN_RATINGS_FOR_PERCENT
    ? Math.round((stats.up / ratings) * 100)
    : null;
};

/**
 * What "Top rated" sorts by: the lower bound of the 95% Wilson interval of the
 * thumbs-up share. One rating of one thumb up is 100%, but it should not sit
 * above 48 up and 3 down — this puts the plan with more evidence first.
 */
export const ratingScore = (stats: PlanStats): number => {
  const n = ratingCount(stats);
  if (n === 0) return 0;
  const z = 1.96;
  const p = stats.up / n;
  const z2 = z * z;
  return (
    (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) /
    (1 + z2 / n)
  );
};

/**
 * A plan stored in Firestore has an auto id (20 letters and digits); built-in
 * plans, auto plans and single-exercise sessions use slugs. Lets the server skip
 * a document read for a session that cannot be a community plan.
 */
export const isStoredPlanId = (id: unknown): id is string =>
  typeof id === "string" && /^[A-Za-z0-9]{20}$/.test(id);

/** The server's day: a player's view or play of a plan counts once in it. */
export const planStatsDayKey = (now: Date = new Date()): string =>
  now.toISOString().slice(0, 10);

/** createdAt arrives as a Firestore Timestamp, a Date or a string, depending on who read it. */
export const planCreatedMs = (plan: Pick<CommunityPlan, "createdAt">): number => {
  const value: unknown = plan.createdAt;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value && typeof value === "object") {
    const stamp = value as {
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof stamp.toMillis === "function") return stamp.toMillis();
    if (typeof stamp.seconds === "number") return stamp.seconds * 1000;
    if (typeof stamp._seconds === "number") return stamp._seconds * 1000;
  }
  return 0;
};

/**
 * The Community tab's order. Popular: most plays, then most views. Top rated:
 * the Wilson score, then the number of ratings. New: newest first. Every order
 * ends on the newest, so plans with no numbers yet do not shuffle.
 */
export const sortCommunityPlans = <T extends CommunityPlan>(
  plans: readonly T[],
  sort: CommunityPlanSort,
): T[] => {
  type Entry = { plan: T; stats: PlanStats; created: number };
  const byNew = (a: Entry, b: Entry) => b.created - a.created;
  const compare: Record<CommunityPlanSort, (a: Entry, b: Entry) => number> = {
    popular: (a, b) =>
      b.stats.plays - a.stats.plays ||
      b.stats.views - a.stats.views ||
      byNew(a, b),
    top: (a, b) =>
      ratingScore(b.stats) - ratingScore(a.stats) ||
      ratingCount(b.stats) - ratingCount(a.stats) ||
      b.stats.plays - a.stats.plays ||
      byNew(a, b),
    new: byNew,
  };

  return plans
    .map((plan) => ({
      plan,
      stats: readPlanStats(plan.stats),
      created: planCreatedMs(plan),
    }))
    .sort(compare[sort])
    .map((entry) => entry.plan);
};

/** The public list with one plan's counters replaced — after a view or a vote. */
export const withPlanStats = <T extends CommunityPlan>(
  plans: T[] | undefined,
  planId: string,
  stats: PlanStats,
): T[] | undefined =>
  plans?.map((plan) => (plan.id === planId ? { ...plan, stats } : plan));
