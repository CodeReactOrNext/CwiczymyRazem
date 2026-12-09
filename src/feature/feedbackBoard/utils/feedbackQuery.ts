import type {
  FeedbackKind,
  FeedbackStatus,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { FEEDBACK_KINDS } from "feature/feedbackBoard/types/feedbackBoard.types";
import {
  type FeedbackSort,
  isFeedbackSort,
} from "feature/feedbackBoard/utils/feedbackSort";

export type FeedbackKindFilter = "all" | FeedbackKind;

/** What the board is showing, as its URL carries it. */
export interface FeedbackBoardState {
  status: FeedbackStatus;
  kind: FeedbackKindFilter;
  sort: FeedbackSort;
  /** Only the threads the viewer opened. */
  mine: boolean;
  /** The thread open beside the list, if any. */
  thread: number | null;
}

type Query = Record<string, string | string[] | undefined>;

export const isFeedbackKind = (value: unknown): value is FeedbackKind =>
  FEEDBACK_KINDS.includes(value as FeedbackKind);

/** Reads the board's state from the URL; anything unknown falls back to the open list. */
export const readBoardQuery = (query: Query): FeedbackBoardState => ({
  status: query.status === "closed" ? "closed" : "open",
  kind: isFeedbackKind(query.kind) ? query.kind : "all",
  sort: isFeedbackSort(query.sort) ? query.sort : "popular",
  mine: query.mine === "1",
  thread:
    typeof query.thread === "string" && /^[1-9]\d*$/.test(query.thread)
      ? Number(query.thread)
      : null,
});

/** The same state as a query, defaults left out so a plain board is plain /feedback. */
export const writeBoardQuery = ({
  status,
  kind,
  sort,
  mine,
  thread,
}: FeedbackBoardState): Record<string, string> => ({
  ...(status === "closed" && { status }),
  ...(kind !== "all" && { kind }),
  ...(sort !== "popular" && { sort }),
  ...(mine && { mine: "1" }),
  ...(thread !== null && { thread: String(thread) }),
});
