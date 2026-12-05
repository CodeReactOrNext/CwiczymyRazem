import { useQuery } from "@tanstack/react-query";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useAppSelector } from "store/hooks";

import { getExerciseStanding } from "../services/bpmProgressService";

/** Reopening a board, or coming back to the exercise, within this window reads nothing again. */
export const EXERCISE_BOARD_CACHE_MS = 10 * 60 * 1000;

export const exerciseStandingKey = (exerciseId: string, userId: string | null) =>
  ["exerciseStanding", exerciseId, userId] as const;

/**
 * The player's place on an exercise's board (two reads, cached). Shared by the
 * session's trophy key, the exercise preview and the board itself, so whichever
 * opens first pays for the others.
 */
export const useExerciseStanding = (exerciseId: string | undefined, enabled = true) => {
  const userAuth = useAppSelector(selectUserAuth);
  return useQuery({
    queryKey: exerciseStandingKey(exerciseId ?? "", userAuth),
    queryFn: () => getExerciseStanding(userAuth!, exerciseId!),
    enabled: enabled && !!userAuth && !!exerciseId,
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });
};
