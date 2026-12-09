import {
  SEASON_FAME_REWARDS,
  SEASON_REWARD_PLACES,
} from "constants/seasonRewards";
import { SeasonService } from "feature/discordBot/services/seasonService";
import type { TopPlayerData } from "feature/discordBot/services/topPlayersService";
import { logger } from "feature/logger/Logger";
import { FieldValue } from "firebase-admin/firestore";
import {
  assignSeasonalAchievements,
  awardSeasonFame,
  hasSeasonalAchievement,
} from "lib/seasons/seasonRewards";
import type { NextApiRequest, NextApiResponse } from "next";
import { firestore } from "utils/firebase/api/firebase.config";

const removeUndefined = <T extends Record<string, any>>(obj: T): Partial<T> => {
  const result: Partial<T> = {};
  Object.keys(obj).forEach(key => {
    if (obj[key] !== undefined) {
      result[key as keyof T] = obj[key];
    }
  });
  return result;
};

const fetchUserDataByDisplayName = async (
  displayName: string,
  index: number
): Promise<TopPlayerData> => {
  try {
    const userSnapshot = await firestore
      .collection("users")
      .where("displayName", "==", displayName)
      .limit(1)
      .get();

    if (!userSnapshot.empty) {
      const userDoc = userSnapshot.docs[0];
      const userData = userDoc.data();

      const playerData: TopPlayerData = {
        uid: userDoc.id,
        displayName,
        points: 0,
        level: userData.level || 1,
        avatar: userData.avatar || null,
      };

      return playerData;
    }


    return {
      uid: `player-${index}`,
      displayName,
      points: 0,
      level: 1,
    };
  } catch {
    logger.warn(`Could not fetch user data for ${displayName}`, {
      context: "dailyTopPlayersUpdate"
    });

    return {
      uid: `player-${index}`,
      displayName,
      points: 0,
      level: 1,
    };
  }
};


const createLogData = (
  topPlayers: TopPlayerData[],
  daysLeftInSeason: number
) => {
  return removeUndefined({
    type: "top_players_update",
    data: new Date().toISOString(),
    topPlayers,
    daysLeftInSeason,
    timestamp: new Date().toISOString(),
  });
};


const checkSeasonEndAndAssignAchievements = async (
  topPlayers: TopPlayerData[],
  seasonData: { daysLeft: number }
): Promise<void> => {
  if (seasonData.daysLeft > 0) {
    return;
  }


  const now = new Date();
  const seasonId = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  logger.info("Season is ending, assigning achievements", {
    context: "dailyTopPlayersUpdate",
    extra: {
      seasonId,
      topPlayersCount: topPlayers.length
    }
  });

  const rankedPlayers = topPlayers.slice(0, SEASON_REWARD_PLACES);
  const playersWithoutAchievements = [];

  for (const player of rankedPlayers) {
    if (!player.uid || player.uid.startsWith('player-')) {
      continue;
    }

    const hasAchievement = await hasSeasonalAchievement(player.uid, seasonId);

    if (!hasAchievement) {
      playersWithoutAchievements.push(player);
    }
  }

  if (playersWithoutAchievements.length === 0) {
    logger.info("All top players already have achievements for this season", {
      context: "dailyTopPlayersUpdate",
      extra: { seasonId }
    });
    return;
  }

  const assignedCount = await assignSeasonalAchievements(
    topPlayers,
    seasonId,
  );

  logger.info(`Assigned ${assignedCount} seasonal achievements`, {
    context: "dailyTopPlayersUpdate",
    extra: { seasonId }
  });

  await awardSeasonFame(topPlayers, seasonId);

  // In-app notification for everyone the ladder pays. Place comes off the ranked
  // list before the placeholder filter — filtering first would tell everyone
  // below a dropped seed player the wrong place.
  const notifPromises = rankedPlayers
    .map((player, i) => ({ player, place: i + 1, fameAmount: SEASON_FAME_REWARDS[i] }))
    .filter(({ player }) => player.uid && !player.uid.startsWith("player-"))
    .map(({ player, place, fameAmount }) => {
      return firestore.collection("notifications").add({
        userId: player.uid,
        type: "season_reward",
        place,
        fameAwarded: fameAmount,
        seasonId,
        isRead: false,
        timestamp: FieldValue.serverTimestamp(),
      });
    });

  await Promise.all(notifPromises);

  logger.info("Season reward notifications sent", {
    context: "dailyTopPlayersUpdate",
    extra: { seasonId, count: notifPromises.length }
  });
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const authHeader = req.headers.authorization;
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  try {
    const seasonService = new SeasonService();
    const seasonData = await seasonService.getSeasonData(5);

    if (!seasonData || !seasonData.players.length) {
      logger.warn("No top players data available for daily update", {
        context: "dailyTopPlayersUpdate"
      });
      return res.status(404).json({ message: "Top players data not found" });
    }

    const topPlayers = await Promise.all(
      seasonData.players.map(async (player, index) => {
        const playerData = await fetchUserDataByDisplayName(player.displayName, index);

        return {
          ...playerData,
          points: player.points
        };
      })
    );

    await checkSeasonEndAndAssignAchievements(topPlayers, seasonData);

    await firestore
      .collection("logs")
      .add(createLogData(topPlayers, seasonData.daysLeft));

    res.status(200).json({ message: "Daily top players update sent" });
  } catch (error) {
    logger.error(error, {
      context: "dailyTopPlayersUpdate",
    });
    res.status(500).json({ message: "Error sending daily top players update" });
  }
} 