import { formatDiscordMessage } from "feature/discordBot/formatters/formatDiscordMessage";
import { sendDiscordMessage } from "feature/discordBot/utils/discord.utils";
import { logger } from "feature/logger/Logger";
import type { FirebaseLogsSongsStatuses } from "feature/logs/types/logs.type";
import { isFeedSongStatus } from "feature/logs/utils/feedVisibility";
import {
  collection,
  doc,
} from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";
import { trackedGetDoc, trackedSetDoc } from "utils/firebase/client/firestoreTracking";



export const firebaseAddSongsLog = async (
  uid: string,
  data: string,
  songTitle: string,
  songArtist: string,
  status: FirebaseLogsSongsStatuses,
  avatarUrl: string | undefined,
  difficulty_rate: number | undefined,
  songId?: string,

) => {
  const logsDocRef = doc(collection(db, "logs"));
  const userDocRef = doc(db, "users", uid);
  const userSnapshot = await trackedGetDoc(userDocRef);
  const userData = userSnapshot.data();
  if (!userData) return;
  const userName = userData.displayName;
  const userAvatarFrame = userData.statistics?.level ?? userData.statistics?.lvl ?? 0;

  const logData = {
    data,
    uid,
    userName,
    songTitle,
    songArtist,
    songId,
    status,
    avatarUrl: avatarUrl || userData.avatar || null,
    userAvatarFrame,
    guildBadge: userData.guildBadge ?? null,
    // Firestore rejects `undefined`, so only attach the rating when present.
    ...(difficulty_rate !== undefined && { difficulty_rate }),
    timestamp: new Date().toISOString(),
  };

  // List chores (added, want to learn, rated) stay off the Activity feed — see isFeedSongStatus.
  // Nothing else reads song logs, so they aren't written at all; Discord still hears about them.
  if (isFeedSongStatus(status)) await trackedSetDoc(logsDocRef, logData);

  try {
    const discordMessage = await formatDiscordMessage(
      {
        ...logData,
        difficulty_rate,
      },
      "PL"
    );
    await sendDiscordMessage(discordMessage as any);

    if (process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL_EN) {
      const discordMessageEn = await formatDiscordMessage(
        {
          ...logData,
          difficulty_rate,
        },
        "EN"
      );
      await sendDiscordMessage(
        discordMessageEn as any,
        process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL_EN
      );
    }
  } catch (error) {
    logger.error(error, {
      context: "addSongsLog",
    });
  }
};
