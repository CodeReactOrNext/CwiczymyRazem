import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "assets/components/ui/dialog";
import { Skeleton } from "assets/components/ui/skeleton";
import { EmptyState } from "components/EmptyState/EmptyState";
import { RankRow } from "feature/leadboard/components/RankRow";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Trophy } from "lucide-react";
import { useAppSelector } from "store/hooks";

import {
  getExerciseLeaderboardCount,
  getExerciseLeaderboardPage,
} from "../services/bpmProgressService";
import {
  EXERCISE_LEADERBOARD_PAGE_SIZE,
  EXERCISE_LEADERBOARD_SIZE,
} from "../utils/exerciseLeaderboard";

/** Reopening the board within this window reads nothing again. */
const BOARD_CACHE_MS = 10 * 60 * 1000;

interface EarTrainingLeaderboardDialogProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseId: string;
  exerciseTitle: string;
}

export const EarTrainingLeaderboardDialog = ({
  isOpen,
  onClose,
  exerciseId,
  exerciseTitle,
}: EarTrainingLeaderboardDialogProps) => {
  const { t } = useTranslation("plans");
  const userAuth = useAppSelector(selectUserAuth);
  const enabled = isOpen && !!exerciseId;

  // The top 100 at most, a page at a time: most players only look at the top.
  const board = useInfiniteQuery({
    queryKey: ["exerciseLeaderboard", exerciseId],
    queryFn: ({ pageParam }) =>
      getExerciseLeaderboardPage(exerciseId, EXERCISE_LEADERBOARD_PAGE_SIZE, pageParam),
    initialPageParam: null as Awaited<ReturnType<typeof getExerciseLeaderboardPage>>["cursor"],
    getNextPageParam: (lastPage, pages) =>
      lastPage.cursor &&
      lastPage.entries.length === EXERCISE_LEADERBOARD_PAGE_SIZE &&
      pages.length * EXERCISE_LEADERBOARD_PAGE_SIZE < EXERCISE_LEADERBOARD_SIZE
        ? lastPage.cursor
        : undefined,
    enabled,
    staleTime: BOARD_CACHE_MS,
    gcTime: BOARD_CACHE_MS,
  });

  const { data: playerCount } = useQuery({
    queryKey: ["exerciseLeaderboardCount", exerciseId],
    queryFn: () => getExerciseLeaderboardCount(exerciseId),
    enabled,
    staleTime: BOARD_CACHE_MS,
    gcTime: BOARD_CACHE_MS,
  });

  const entries = board.data?.pages.flatMap((page) => page.entries) ?? [];
  const players = playerCount ?? entries.length;
  const isCut = !board.hasNextPage && players > entries.length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      {/* Above the Community drawer (z-110) — the activity feed opens this from inside it. */}
      <DialogContent overlayClassName="z-[120]" className="z-[120] bg-zinc-950 p-0 max-h-[85vh] flex flex-col">
        <div className="p-8 pb-5 pr-14 sm:pr-16 shrink-0">
          <DialogHeader className="mb-0 text-left">
            <div className="flex items-center gap-3 mb-3">
              <Trophy className="w-5 h-5 text-amber-400" />
              <span className="text-xs font-medium text-zinc-400">{t("leaderboard.title")}</span>
              {players > 0 && (
                <span className="text-xs font-semibold text-zinc-500 tabular-nums">
                  · {players === 1 ? t("leaderboard.player_one") : t("leaderboard.players", { count: players })}
                </span>
              )}
            </div>
            <DialogTitle className="text-xl font-bold text-white tracking-tight text-left">
              {exerciseTitle}
            </DialogTitle>
          </DialogHeader>
        </div>

        <div className="overflow-y-auto flex-1 px-8 pb-8 min-h-0 custom-scrollbar">
          {board.isPending ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 p-4 rounded-lg bg-zinc-900/40">
                  <Skeleton className="w-9 h-9 rounded-full" />
                  <Skeleton className="w-10 h-10 rounded-full" />
                  <Skeleton className="flex-1 h-4" />
                  <Skeleton className="w-16 h-5" />
                </div>
              ))}
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              size="compact"
              icon={<Trophy />}
              title={t("leaderboard.empty")}
              description={t("leaderboard.empty_hint")}
              className="bg-transparent px-0"
            />
          ) : (
            <>
              <ol className="flex flex-col gap-2">
                {entries.map((entry, index) => (
                  <RankRow
                    key={entry.userId}
                    place={index + 1}
                    nick={entry.displayName || t("custom.anonymous")}
                    avatarUrl={entry.avatar}
                    profileId={entry.userId}
                    isCurrentUser={entry.userId === userAuth}
                    score={entry.score}
                    // Older entries and metronome-less exercises simply have no tempo to show.
                    scoreLabel={entry.bpm != null ? `${entry.bpm} BPM` : undefined}
                    density="compact"
                  />
                ))}
              </ol>
              {board.hasNextPage && (
                <Button
                  variant="ghost"
                  size="lg"
                  className="mt-4 w-full"
                  loading={board.isFetchingNextPage}
                  onClick={() => board.fetchNextPage()}>
                  {t("leaderboard.show_more")}
                </Button>
              )}
              {isCut && (
                <p className="mt-6 text-center text-sm text-zinc-500">
                  {t("leaderboard.top_only", { count: EXERCISE_LEADERBOARD_SIZE })}
                </p>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
