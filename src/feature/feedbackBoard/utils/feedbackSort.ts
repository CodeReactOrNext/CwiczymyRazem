import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";
import { byPopularity } from "feature/feedbackBoard/utils/feedbackPopularity";

/**
 * The list's orders: what people want most, what was filed last, and where
 * somebody wrote or changed something last (asked for in thread #89).
 */
export const FEEDBACK_SORTS = ["popular", "newest", "active"] as const;

export type FeedbackSort = (typeof FEEDBACK_SORTS)[number];

export const isFeedbackSort = (value: unknown): value is FeedbackSort =>
  FEEDBACK_SORTS.includes(value as FeedbackSort);

type Sortable = Pick<
  FeedbackThreadSummary,
  | "number"
  | "voteCount"
  | "discordLikeCount"
  | "commentCount"
  | "createdAt"
  | "updatedAt"
>;

/** Later first; the higher number wins a tie, as a thread filed later has. */
const byLatest =
  (field: "createdAt" | "updatedAt") =>
  (a: Sortable, b: Sortable): number =>
    Date.parse(b[field]) - Date.parse(a[field]) || b.number - a.number;

const COMPARE: Record<FeedbackSort, (a: Sortable, b: Sortable) => number> = {
  popular: byPopularity,
  newest: byLatest("createdAt"),
  active: byLatest("updatedAt"),
};

/** A sorted copy; the list it came from stays as it was. */
export const sortFeedbackThreads = <T extends Sortable>(
  threads: readonly T[],
  sort: FeedbackSort,
): T[] => [...threads].sort(COMPARE[sort]);

/** Each thread's place in that order, by number. */
export const rankFeedbackThreads = (
  threads: readonly Sortable[],
  sort: FeedbackSort,
): Map<number, number> =>
  new Map(
    sortFeedbackThreads(threads, sort).map((thread, index) => [
      thread.number,
      index,
    ]),
  );
