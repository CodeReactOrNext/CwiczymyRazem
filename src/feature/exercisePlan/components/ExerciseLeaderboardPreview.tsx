import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { RankRow } from "feature/leadboard/components/RankRow";
import { selectUserAuth, selectUserAvatar } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { useAppSelector } from "store/hooks";

import { EXERCISE_BOARD_CACHE_MS, useExerciseStanding } from "../hooks/useExerciseStanding";
import { getExerciseLeaderboardCount, getExerciseLeaderboardPage } from "../services/bpmProgressService";
import { EarTrainingLeaderboardDialog } from "./EarTrainingLeaderboardDialog";

/** Rows the preview reads: the podium, nothing more. */
const PREVIEW_SIZE = 3;

interface ExerciseLeaderboardPreviewProps {
  exerciseId: string;
  exerciseTitle: string;
}

/**
 * The top three of an exercise's board and the player's own place, inside the
 * exercise preview — so the board is in sight before the exercise is ever
 * played. "See all" opens the full board.
 */
export const ExerciseLeaderboardPreview = ({ exerciseId, exerciseTitle }: ExerciseLeaderboardPreviewProps) => {
  const { t } = useTranslation("plans");
  const userAuth = useAppSelector(selectUserAuth);
  const userAvatar = useAppSelector(selectUserAvatar);
  const [isBoardOpen, setIsBoardOpen] = useState(false);

  const { data: top, isPending } = useQuery({
    queryKey: ["exerciseLeaderboardTop", exerciseId],
    queryFn: () => getExerciseLeaderboardPage(exerciseId, PREVIEW_SIZE),
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });
  const { data: playerCount } = useQuery({
    queryKey: ["exerciseLeaderboardCount", exerciseId],
    queryFn: () => getExerciseLeaderboardCount(exerciseId),
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });

  const entries = top?.entries ?? [];
  const isInTop = !!userAuth && entries.some((entry) => entry.userId === userAuth);
  const { data: standing } = useExerciseStanding(exerciseId, !isPending && !isInTop);
  const players = playerCount ?? entries.length;

  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between gap-3'>
        <h4 className='flex items-center gap-2 text-sm font-medium text-zinc-400'>
          <Trophy className='h-4 w-4 text-amber-400' />
          {t("leaderboard.title")}
          {players > 0 && (
            <span className='tabular-nums text-zinc-500'>
              · {players === 1 ? t("leaderboard.player_one") : t("leaderboard.players", { count: players })}
            </span>
          )}
        </h4>
        {entries.length > 0 && (
          <Button variant='ghost' size='sm' onClick={() => setIsBoardOpen(true)}>
            {t("leaderboard.see_all")}
          </Button>
        )}
      </div>

      {isPending ? (
        <div className='flex flex-col gap-2'>
          {Array.from({ length: PREVIEW_SIZE }).map((_, i) => (
            <Skeleton key={i} className='h-14 w-full rounded-xl' />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p className='rounded-lg bg-zinc-900/40 p-5 text-sm text-zinc-400'>
          {t("leaderboard.empty")} · {t("leaderboard.empty_hint")}
        </p>
      ) : (
        <ol className='flex flex-col gap-2'>
          {entries.map((entry, index) => (
            <RankRow
              key={entry.userId}
              place={index + 1}
              nick={entry.displayName || t("custom.anonymous")}
              avatarUrl={entry.avatar}
              profileId={entry.userId}
              isCurrentUser={entry.userId === userAuth}
              score={entry.score.toLocaleString()}
              scoreLabel={entry.bpm != null ? `${entry.bpm} BPM` : undefined}
              density='compact'
            />
          ))}
          {!isInTop && standing && (
            <RankRow
              place={standing.rank}
              nick={t("leaderboard.you")}
              avatarUrl={userAvatar}
              profileId={userAuth}
              isCurrentUser
              score={standing.score.toLocaleString()}
              scoreLabel={standing.bpm != null ? `${standing.bpm} BPM` : undefined}
              density='compact'
              className='mt-2'
            />
          )}
        </ol>
      )}

      <EarTrainingLeaderboardDialog
        isOpen={isBoardOpen}
        onClose={() => setIsBoardOpen(false)}
        exerciseId={exerciseId}
        exerciseTitle={exerciseTitle}
      />
    </div>
  );
};
