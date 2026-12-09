import { SEASON_FAME_REWARDS, SEASON_REWARD_PLACES } from "constants/seasonRewards";
import type { TopPlayerData } from "feature/discordBot/services/topPlayersService";
import { logger } from "feature/logger/Logger";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * End-of-season payouts, run by the daily-top-players cron. They write into
 * other players' documents (a medal and Fame), so they go through the Admin
 * SDK — the Firestore rules keep every client out of anybody else's user doc.
 */

const achievementRef = (uid: string, seasonId: string) =>
  firestore.doc(`users/${uid}/seasonalAchievements/${seasonId}`);

export const hasSeasonalAchievement = async (
  userId: string,
  seasonId: string
): Promise<boolean> => {
  try {
    return (await achievementRef(userId, seasonId).get()).exists;
  } catch (error) {
    logger.error("Error checking if user has seasonal achievement", {
      context: "seasonRewards",
      extra: { userId, seasonId, error },
    });
    return false;
  }
};

export const assignSeasonalAchievements = async (
  topPlayers: TopPlayerData[],
  seasonId: string
): Promise<number> => {
  try {
    const now = Timestamp.now();
    const rankedPlayers = topPlayers.slice(0, SEASON_REWARD_PLACES);
    const writes: Promise<unknown>[] = [];

    rankedPlayers.forEach((player, i) => {
      if (!player.uid) {
        logger.error("Player missing UID when assigning seasonal achievement", {
          context: "seasonRewards",
          extra: { player },
        });
        return;
      }

      writes.push(
        achievementRef(player.uid, seasonId).set({
          seasonId,
          place: i + 1,
          points: player.points || 0,
          achievedAt: now,
        })
      );
    });

    await Promise.all(writes);
    logger.info("Seasonal achievements assigned successfully", {
      context: "seasonRewards",
      extra: { seasonId, assignedCount: writes.length },
    });
    return writes.length;
  } catch (error) {
    logger.error("Error assigning seasonal achievements", {
      context: "seasonRewards",
      extra: { seasonId, error },
    });
    return 0;
  }
};

export const awardSeasonFame = async (
  topPlayers: TopPlayerData[],
  seasonId: string
): Promise<void> => {
  // Place is read off the ranked list *before* the placeholder filter: filtering
  // first and then using the map index would promote everyone below a dropped
  // seed player by one place, and hand them someone else's Fame.
  const updates = topPlayers
    .slice(0, SEASON_REWARD_PLACES)
    .map((player, i) => ({ player, fame: SEASON_FAME_REWARDS[i] }))
    .filter(({ player }) => player.uid && !player.uid.startsWith("player-"))
    .map(({ player, fame }) =>
      firestore
        .collection("users")
        .doc(player.uid!)
        .update({ "statistics.fame": FieldValue.increment(fame) })
    );

  await Promise.all(updates);

  logger.info("Season fame awarded", {
    context: "seasonRewards",
    extra: { seasonId, count: updates.length },
  });
};
