import axios from "axios";
import type {
  FeedbackBoard,
  FeedbackCloseReason,
  FeedbackKind,
  FeedbackStatus,
  FeedbackThread,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { auth } from "utils/firebase/client/firebase.utils";

export const feedbackBoardQueryKey = (status: FeedbackStatus) =>
  ["feedback-board", "list", status] as const;

export const feedbackThreadQueryKey = (number: number) =>
  ["feedback-board", "thread", number] as const;

const post = async <T>(
  url: string,
  body: Record<string, unknown> = {},
): Promise<T> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const idToken = await user.getIdToken();
  const { data } = await axios.post<T>(url, { idToken, ...body });
  return data;
};

export const fetchFeedbackBoard = (status: FeedbackStatus) =>
  post<FeedbackBoard>("/api/feedback-board/list", { status });

export const fetchFeedbackThread = (number: number) =>
  post<FeedbackThread>("/api/feedback-board/thread", { number });

export const createFeedbackThread = (input: {
  kind: FeedbackKind;
  title: string;
  body: string;
  client: string | null;
}) => post<{ number: number }>("/api/feedback-board/create", input);

export const commentOnFeedbackThread = (number: number, body: string) =>
  post<FeedbackThread>("/api/feedback-board/comment", { number, body });

export const setFeedbackThreadStatus = (
  number: number,
  status: FeedbackStatus,
  reason?: FeedbackCloseReason,
) =>
  post<FeedbackThread>("/api/feedback-board/status", {
    number,
    status,
    reason,
  });

export const toggleFeedbackVote = (number: number) =>
  post<{ voteCount: number; hasMyVote: boolean }>("/api/feedback-board/vote", {
    number,
  });

export const relabelFeedbackThread = (number: number, kind: FeedbackKind) =>
  post<FeedbackThread>("/api/feedback-board/moderate", {
    number,
    action: "relabel",
    kind,
  });

export const deleteFeedbackThread = (number: number) =>
  post<{ ok: true }>("/api/feedback-board/moderate", {
    number,
    action: "delete",
  });

export const editFeedbackThread = (
  number: number,
  input: { title: string; body: string },
) => post<FeedbackThread>("/api/feedback-board/edit", { number, ...input });

export const editFeedbackComment = (
  number: number,
  entryId: string,
  body: string,
) =>
  post<FeedbackThread>("/api/feedback-board/edit", { number, entryId, body });

export const deleteFeedbackComment = (number: number, entryId: string) =>
  post<FeedbackThread>("/api/feedback-board/delete-comment", {
    number,
    entryId,
  });

/** The API's error code ("LIMIT", "FORBIDDEN"…), when there is one. */
export const feedbackErrorCode = (error: unknown): string | null =>
  axios.isAxiosError(error) && typeof error.response?.data?.error === "string"
    ? error.response.data.error
    : null;
