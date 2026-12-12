import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  commentOnFeedbackThread,
  createFeedbackThread,
  deleteFeedbackComment,
  deleteFeedbackThread,
  editFeedbackComment,
  editFeedbackThread,
  feedbackBoardQueryKey,
  feedbackErrorCode,
  feedbackThreadQueryKey,
  fetchFeedbackBoard,
  fetchFeedbackThread,
  relabelFeedbackThread,
  setFeedbackThreadStatus,
  toggleFeedbackVote,
} from "feature/feedbackBoard/services/feedbackBoard.service";
import type {
  FeedbackBoard,
  FeedbackCloseReason,
  FeedbackKind,
  FeedbackStatus,
  FeedbackThread,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { useTranslation } from "hooks/useTranslation";
import { toast } from "sonner";

const LISTS_KEY = ["feedback-board", "list"] as const;

/** One status's threads. Refetched on every visit, so a new thread is there without a reload. */
export const useFeedbackBoard = (status: FeedbackStatus, enabled: boolean) =>
  useQuery({
    queryKey: feedbackBoardQueryKey(status),
    queryFn: () => fetchFeedbackBoard(status),
    enabled,
    staleTime: 30_000,
    refetchOnMount: "always",
  });

/**
 * One thread. Polled while open: replies written on Discord come in through
 * this read, and a minute is how often the server asks Discord for them.
 */
export const useFeedbackThread = (number: number, enabled: boolean) =>
  useQuery({
    queryKey: feedbackThreadQueryKey(number),
    queryFn: () => fetchFeedbackThread(number),
    enabled: enabled && number > 0,
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: (failures, error) =>
      feedbackErrorCode(error) !== "NOT_FOUND" && failures < 2,
  });

/** The toast for a failed write, from the API's error code. */
const useFeedbackErrorToast = () => {
  const { t } = useTranslation("feedback");
  return (error: unknown) => {
    const code = feedbackErrorCode(error);
    toast.error(
      code === "LIMIT"
        ? t("board.errors.limit")
        : code === "FORBIDDEN"
          ? t("board.errors.forbidden")
          : code === "NOT_FOUND"
            ? t("board.errors.not_found")
            : t("error"),
    );
  };
};

/** The server's copy of a thread after a write, and the lists marked stale. */
const applyThread = (queryClient: QueryClient, thread: FeedbackThread) => {
  queryClient.setQueryData(feedbackThreadQueryKey(thread.number), thread);
  void queryClient.invalidateQueries({ queryKey: LISTS_KEY });
};

export const useCreateFeedbackThread = () => {
  const queryClient = useQueryClient();
  const onError = useFeedbackErrorToast();
  return useMutation({
    mutationFn: createFeedbackThread,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LISTS_KEY }),
    onError,
  });
};

export const useFeedbackThreadActions = (number: number) => {
  const queryClient = useQueryClient();
  const onError = useFeedbackErrorToast();
  const onSuccess = (thread: FeedbackThread) =>
    applyThread(queryClient, thread);

  const comment = useMutation({
    mutationFn: (body: string) => commentOnFeedbackThread(number, body),
    onSuccess,
    onError,
  });

  const setStatus = useMutation({
    mutationFn: ({
      status,
      reason,
    }: {
      status: FeedbackStatus;
      reason?: FeedbackCloseReason;
    }) => setFeedbackThreadStatus(number, status, reason),
    onSuccess,
    onError,
  });

  const relabel = useMutation({
    mutationFn: (kind: FeedbackKind) => relabelFeedbackThread(number, kind),
    onSuccess,
    onError,
  });

  const edit = useMutation({
    mutationFn: (input: { title: string; body: string }) =>
      editFeedbackThread(number, input),
    onSuccess,
    onError,
  });

  const editComment = useMutation({
    mutationFn: ({ entryId, body }: { entryId: string; body: string }) =>
      editFeedbackComment(number, entryId, body),
    onSuccess,
    onError,
  });

  const removeComment = useMutation({
    mutationFn: (entryId: string) => deleteFeedbackComment(number, entryId),
    onSuccess,
    onError,
  });

  const removeThread = useMutation({
    mutationFn: () => deleteFeedbackThread(number),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: feedbackThreadQueryKey(number) });
      void queryClient.invalidateQueries({ queryKey: LISTS_KEY });
    },
    onError,
  });

  return {
    comment,
    setStatus,
    relabel,
    edit,
    editComment,
    removeComment,
    removeThread,
  };
};

/** Thumbs-up from a list row or a thread: every cached copy of the thread takes the new count. */
export const useFeedbackVote = () => {
  const queryClient = useQueryClient();
  const onError = useFeedbackErrorToast();

  return useMutation({
    mutationFn: (number: number) => toggleFeedbackVote(number),
    onSuccess: ({ voteCount, hasMyVote }, number) => {
      queryClient.setQueryData<FeedbackThread>(
        feedbackThreadQueryKey(number),
        (thread) => (thread ? { ...thread, voteCount, hasMyVote } : thread),
      );
      // The likers' names come from the server: read the thread again for them.
      void queryClient.invalidateQueries({
        queryKey: feedbackThreadQueryKey(number),
      });
      queryClient.setQueriesData<FeedbackBoard>(
        { queryKey: LISTS_KEY },
        (board) =>
          board
            ? {
                ...board,
                threads: board.threads.map((thread) =>
                  thread.number === number
                    ? { ...thread, voteCount, hasMyVote }
                    : thread,
                ),
              }
            : board,
      );
    },
    onError,
  });
};
