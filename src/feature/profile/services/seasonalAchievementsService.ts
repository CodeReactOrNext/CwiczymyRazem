import { logger } from "feature/logger/Logger";
import type { Timestamp } from "firebase/firestore";
import { collection } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";
import { trackedGetDocs } from "utils/firebase/client/firestoreTracking";

export interface SeasonalAchievement {
  seasonId: string;
  place: number;
  points: number;
  achievedAt: Timestamp;
}

export const getUserSeasonalAchievements = async (userId: string): Promise<SeasonalAchievement[]> => {
  try {
    const achievementsRef = collection(db, "users", userId, "seasonalAchievements");
    const snapshot = await trackedGetDocs(achievementsRef);

    const achievements: SeasonalAchievement[] = [];
    snapshot.forEach((doc) => {
      achievements.push(doc.data() as SeasonalAchievement);
    });

    return achievements.sort((a, b) => b.achievedAt.toMillis() - a.achievedAt.toMillis());
  } catch (error) {
    logger.error("Error fetching user seasonal achievements", {
      context: "seasonalAchievementsService",
      extra: { userId, error }
    });
    return [];
  }
};

// Assigning medals and season Fame is server-side: see lib/seasons/seasonRewards.
