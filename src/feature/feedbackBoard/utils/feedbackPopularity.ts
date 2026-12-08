import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";

type Counted = Pick<
  FeedbackThreadSummary,
  "number" | "voteCount" | "discordLikeCount" | "commentCount"
>;

/** Likes from both places: +1s on the site and reactions on Discord. */
export const feedbackLikes = (thread: Counted): number =>
  thread.voteCount + thread.discordLikeCount;

/** How much a thread matters to people: every like and every reply counts one. */
export const feedbackPopularity = (thread: Counted): number =>
  feedbackLikes(thread) + thread.commentCount;

/** The board's order: most popular first, the newer of two equals on top. */
export const byPopularity = (a: Counted, b: Counted): number =>
  feedbackPopularity(b) - feedbackPopularity(a) || b.number - a.number;
