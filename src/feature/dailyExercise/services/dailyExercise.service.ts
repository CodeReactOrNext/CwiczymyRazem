import axios from "axios";
import type {
  DailyExerciseEntry,
  DailyExerciseLeaderboard,
  DailyExerciseSubmission,
  DailyRunDetail,
} from "feature/dailyExercise/types/dailyExercise.types";
import { rememberDailyBoardExercise } from "feature/dailyExercise/utils/dailyExercise";
import { auth } from "utils/firebase/client/firebase.utils";

export const dailyLeaderboardQueryKey = (dayKey: string, uid: string | null) =>
  ["daily-exercise-leaderboard", dayKey, uid] as const;

export const fetchDailyLeaderboard = async (
  dayKey: string,
  uid: string | null,
): Promise<DailyExerciseLeaderboard> => {
  const { data } = await axios.get<DailyExerciseLeaderboard>(
    "/api/daily-exercise/leaderboard",
    { params: { day: dayKey, ...(uid ? { uid } : {}) } },
  );
  // A session started from here banks its run by the board's exercise, not the draw.
  rememberDailyBoardExercise(data.dayKey, data.exerciseId);
  return data;
};

/** `updatedAt` is part of the key and the address, so a better run is a new one. */
export const dailyRunQueryKey = (dayKey: string, entry: DailyExerciseEntry) =>
  ["daily-exercise-run", dayKey, entry.userId, entry.updatedAt] as const;

export const fetchDailyRun = async (
  dayKey: string,
  entry: DailyExerciseEntry,
): Promise<DailyRunDetail> => {
  const { data } = await axios.get<DailyRunDetail>("/api/daily-exercise/run", {
    params: { day: dayKey, uid: entry.userId, v: entry.updatedAt },
  });
  return data;
};

export const submitDailyExerciseScore = async (
  submission: DailyExerciseSubmission,
): Promise<{ isNewBest: boolean }> => {
  const idToken = await auth.currentUser!.getIdToken();
  const { data } = await axios.post<{ isNewBest: boolean }>(
    "/api/daily-exercise/submit",
    { idToken, ...submission },
  );
  return data;
};
