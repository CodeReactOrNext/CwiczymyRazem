import type { AchievementList } from "feature/achievements/types";
import { formatDiscordMessage } from "feature/discordBot/formatters/formatDiscordMessage";
import { sendDiscordMessage } from "feature/discordBot/utils/discord.utils";
import { logger } from "feature/logger/Logger";
import type { LoggedBossRun } from "feature/logs/types/logs.type";
import type { ReportSongEntry } from "feature/user/view/ReportView/ReportView.types";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * The feed entry for a filed practice report. Server-only — written by
 * `submitPracticeReport` on the Admin SDK, since the route has no Firebase
 * sign-in and the rules refuse a signed-out caller's reads and writes.
 */
export const firebaseAddLogReport = async (
  uid: string,
  data: string,
  points: number,
  newAchievements: AchievementList[],
  newLevel: { isNewLevel: boolean; level: number },
  timeSumary: {
    techniqueTime: number;
    theoryTime: number;
    hearingTime: number;
    creativityTime: number;
    sumTime: number;
  },
  avatarUrl: string | undefined,
  planId?: string | null,
  songDetails?: {
    songId?: string;
    songTitle?: string;
    songArtist?: string;
    /** Every song of a multi-song session with its own slice of the time. */
    songs?: ReportSongEntry[];
  },
  streak?: number,
  skillPointsGained?: Record<string, number>,
  newRecords?: {
    maxPoints?: boolean;
    longestSession?: boolean;
    maxStreak?: boolean;
    newLevel?: boolean;
  },
  exerciseRecords?: {
    micHighScore?: { exerciseTitle: string; score: number; accuracy: number };
    earTrainingHighScore?: { exerciseTitle: string; score: number };
  },
  exerciseTitle?: string,
  micPerformance?: { score: number; accuracy: number; bpm?: number; rank?: number },
  earTrainingPerformance?: { score: number; rank?: number },
  /** What the session practiced, so the feed can open it — already sanitized by the caller. */
  practiced?: { exerciseIds?: string[]; lessonVideoId?: string },
  /** A boss fight's furthest phase cleared — already sanitized by the caller. */
  bossRun?: LoggedBossRun,
  /** The feed streak milestone this session reached, when it reached one. */
  streakMilestone?: number | null
) => {
  const logsDocRef = firestore.collection("logs").doc();
  const userSnapshot = await firestore.collection("users").doc(uid).get();
  const userData = userSnapshot.data();
  if (!userData) return;
  const userName = userData.displayName;
  const userAvatarFrame = userData.statistics?.lbl ?? userData.statistics?.level ?? userData.statistics?.lvl ?? 0;

  const logData = {
    data,
    uid,
    userName,
    userAvatarFrame,
    guildBadge: userData.guildBadge ?? null,
    points,
    newAchievements,
    newLevel,
    timestamp: new Date().toISOString(),
    timeSumary,
    avatarUrl: avatarUrl || userData.avatar || null,
    planId,
    streak,
    ...(streakMilestone && { streakMilestone }),
    ...(exerciseTitle && { exerciseTitle }),
    ...(micPerformance && { micPerformance }),
    ...(earTrainingPerformance && { earTrainingPerformance }),
    ...(practiced?.exerciseIds && { exerciseIds: practiced.exerciseIds }),
    ...(practiced?.lessonVideoId && { lessonVideoId: practiced.lessonVideoId }),
    ...(bossRun && { bossRun }),
    ...songDetails,
    ...(skillPointsGained && Object.keys(skillPointsGained).length > 0 && { skillPointsGained }),
    ...(newRecords && { newRecords }),
    ...(exerciseRecords && { exerciseRecords }),
  };

  await logsDocRef.set(logData);

  try {
    const discordMessage = await formatDiscordMessage(logData, "PL");
    await sendDiscordMessage(discordMessage as any);

    if (process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL_EN) {
      const discordMessageEn = await formatDiscordMessage(logData, "EN");
      await sendDiscordMessage(
        discordMessageEn as any,
        process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL_EN
      );
    }
  } catch (error) {
    logger.error(error, {
      context: "addLogReport",
    });
  }
};
