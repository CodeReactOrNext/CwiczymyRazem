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



interface SongLogInput {
  uid: string;
  data: string;
  songTitle: string;
  songArtist: string;
  songId?: string;
  status: FirebaseLogsSongsStatuses;
  avatarUrl: string | undefined;
  difficulty_rate: number | undefined;
}

/** The feed row for a song status change, from the player's user document. */
export const buildSongLog = (
  userData: Record<string, any>,
  input: SongLogInput
) => ({
  data: input.data,
  uid: input.uid,
  userName: userData.displayName,
  songTitle: input.songTitle,
  songArtist: input.songArtist,
  songId: input.songId,
  status: input.status,
  avatarUrl: input.avatarUrl || userData.avatar || null,
  userAvatarFrame: userData.statistics?.level ?? userData.statistics?.lvl ?? 0,
  guildBadge: userData.guildBadge ?? null,
  // Firestore rejects `undefined`, so only attach the rating when present.
  ...(input.difficulty_rate !== undefined && { difficulty_rate: input.difficulty_rate }),
  timestamp: new Date().toISOString(),
});

/** Posts a song log to the PL (and, if configured, EN) Discord channel. */
export const announceSongLog = async (
  logData: ReturnType<typeof buildSongLog>,
  difficulty_rate: number | undefined
) => {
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

  const logData = buildSongLog(userData, {
    uid,
    data,
    songTitle,
    songArtist,
    songId,
    status,
    avatarUrl,
    difficulty_rate,
  });

  // List chores (added, want to learn, rated) stay off the Activity feed — see isFeedSongStatus.
  // Nothing else reads song logs, so they aren't written at all; Discord still hears about them.
  if (isFeedSongStatus(status)) await trackedSetDoc(logsDocRef, logData);

  await announceSongLog(logData, difficulty_rate);
};
