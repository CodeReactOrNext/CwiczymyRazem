import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";

type Counted = Pick<
  FeedbackThreadSummary,
  "number" | "voteCount" | "discordLikeCount" | "commentCount"
>;

/**
 * What a reply is worth next to a like. A like is somebody saying "me too"; a
 * long back-and-forth is often two people, so replies only nudge the order
 * (owner's call, 2026-12-08: ten replies weigh as much as one like).
 */
export const COMMENT_WEIGHT = 0.1;

/** Likes from both places: +1s on the site and reactions on Discord. */
export const feedbackLikes = (thread: Counted): number =>
  thread.voteCount + thread.discordLikeCount;

/** How much a thread matters to people: every like counts one, every reply a tenth. */
export const feedbackPopularity = (thread: Counted): number =>
  feedbackLikes(thread) + thread.commentCount * COMMENT_WEIGHT;

/** The board's order: most popular first, the newer of two equals on top. */
export const byPopularity = (a: Counted, b: Counted): number =>
  feedbackPopularity(b) - feedbackPopularity(a) || b.number - a.number;
