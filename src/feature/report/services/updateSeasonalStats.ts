import type { StatisticsDataInterface } from "types/api.types";
import { firestore } from "utils/firebase/api/firebase.config";

type SessionTime = {
  techniqueTime: number;
  theoryTime: number;
  hearingTime: number;
  creativityTime: number;
  sumTime: number;
};

const EMPTY_SEASON_ROW = {
  points: 0,
  sessionCount: 0,
  time: {
    creativity: 0,
    hearing: 0,
    technique: 0,
    theory: 0,
    longestSession: 0,
  },
  achievements: [],
};

/**
 * A player's row of the seasonal ladder after one more session: the stored row
 * (or an empty one) with the session's points and time added on, and the
 * player's current name, avatar and guitar copied in for the leaderboard.
 */
export const buildSeasonalStatsRow = (
  currentSeasonData: Record<string, any> | undefined,
  userData: Record<string, any> | undefined,
  stats: StatisticsDataInterface,
  sessionTime: SessionTime,
  pointsGained: number,
  seasonId: string
) => {
  const current = currentSeasonData ?? EMPTY_SEASON_ROW;
  return {
    ...current,
    points: (current.points || 0) + pointsGained,
    sessionCount: (current.sessionCount || 0) + 1,
    time: {
      creativity:
        (current.time?.creativity || 0) + (sessionTime.creativityTime || 0),
      hearing: (current.time?.hearing || 0) + (sessionTime.hearingTime || 0),
      technique:
        (current.time?.technique || 0) + (sessionTime.techniqueTime || 0),
      theory: (current.time?.theory || 0) + (sessionTime.theoryTime || 0),
      longestSession: Math.max(
        current.time?.longestSession || 0,
        sessionTime.sumTime || 0
      ),
    },
    achievements: stats.achievements || [],
    lvl: stats.lvl || 1,
    lastReportDate: stats.lastReportDate || new Date().toISOString(),
    displayName: userData?.displayName || "Unknown User",
    avatar: userData?.avatar || "",
    selectedGuitar: userData?.selectedGuitar || "",
    selectedGuitarYear: userData?.selectedGuitarYear || 0,
    selectedGuitarCountry: userData?.selectedGuitarCountry || "",
    seasonId,
  };
};

// Server-only, on the Admin SDK — see `firebaseSetUserExerciseRaprot`.
export const updateSeasonalStats = async (
  userId: string,
  stats: StatisticsDataInterface,
  sessionTime: SessionTime,
  pointsGained: number,
  seasonId: string
) => {
  const userSeasonRef = firestore
    .collection("seasons")
    .doc(seasonId)
    .collection("users")
    .doc(userId);

  const [userSeasonDoc, userDoc] = await Promise.all([
    userSeasonRef.get(),
    firestore.collection("users").doc(userId).get(),
  ]);

  const updatedSeasonData = buildSeasonalStatsRow(
    userSeasonDoc.exists ? userSeasonDoc.data() : undefined,
    userDoc.data(),
    stats,
    sessionTime,
    pointsGained,
    seasonId
  );

  await userSeasonRef.set(updatedSeasonData, { merge: true });
};
