import type {
  FirebaseLogsCaseOpenInterface,
  FirebaseLogsDailyQuestInterface,
  FirebaseLogsDiscordPromoInterface,
  FirebaseLogsDonationInterface,
  FirebaseLogsDuelResultInterface,
  FirebaseLogsDuelWaitingInterface,
  FirebaseLogsExamPassedInterface,
  FirebaseLogsGoalCompletedInterface,
  FirebaseLogsGoalCreatedInterface,
  FirebaseLogsGuildLevelInterface,
  FirebaseLogsInterface,
  FirebaseLogsMarketplaceInterface,
  FirebaseLogsMarketplacePurchaseInterface,
  FirebaseLogsPlayerJoinedInterface,
  FirebaseLogsPlaylistInterface,
  FirebaseLogsRecordingsInterface,
  FirebaseLogsRoadmapPublishedInterface,
  FirebaseLogsRoadmapStepInterface,
  FirebaseLogsSongsInterface,
  FirebaseLogsSupportAskInterface,
  FirebaseLogsTopPlayersInterface,
} from "feature/logs/types/logs.type";

export type AnyFirebaseLog =
  | FirebaseLogsSongsInterface
  | FirebaseLogsInterface
  | FirebaseLogsTopPlayersInterface
  | FirebaseLogsRecordingsInterface
  | FirebaseLogsDailyQuestInterface
  | FirebaseLogsCaseOpenInterface
  | FirebaseLogsMarketplaceInterface
  | FirebaseLogsMarketplacePurchaseInterface
  | FirebaseLogsPlaylistInterface
  | FirebaseLogsExamPassedInterface
  | FirebaseLogsRoadmapStepInterface
  | FirebaseLogsRoadmapPublishedInterface
  | FirebaseLogsGoalCompletedInterface
  | FirebaseLogsGoalCreatedInterface
  | FirebaseLogsSupportAskInterface
  | FirebaseLogsDonationInterface
  | FirebaseLogsGuildLevelInterface
  | FirebaseLogsDuelResultInterface
  | FirebaseLogsDuelWaitingInterface
  | FirebaseLogsPlayerJoinedInterface
  | FirebaseLogsDiscordPromoInterface;

export const isFirebaseLogsSongs = (
  log: AnyFirebaseLog
): log is FirebaseLogsSongsInterface => {
  return (log as FirebaseLogsSongsInterface).status !== undefined;
};

export const isFirebaseLogsTopPlayers = (
  log: AnyFirebaseLog
): log is FirebaseLogsTopPlayersInterface => {
  return (log as FirebaseLogsTopPlayersInterface).type === "top_players_update";
};

export const isFirebaseLogsRecording = (
  log: AnyFirebaseLog
): log is FirebaseLogsRecordingsInterface => {
  return (log as FirebaseLogsRecordingsInterface).type === "recording_added";
};

export const isFirebaseLogsDailyQuest = (
  log: AnyFirebaseLog
): log is FirebaseLogsDailyQuestInterface => {
  return (log as FirebaseLogsDailyQuestInterface).type === "daily_quest_completed";
};

export const isFirebaseLogsCaseOpen = (
  log: AnyFirebaseLog
): log is FirebaseLogsCaseOpenInterface => {
  return (log as FirebaseLogsCaseOpenInterface).type === "case_open";
};

export const isFirebaseLogsMarketplace = (
  log: AnyFirebaseLog
): log is FirebaseLogsMarketplaceInterface => {
  return (log as FirebaseLogsMarketplaceInterface).type === "marketplace_listing";
};

export const isFirebaseLogsMarketplacePurchase = (
  log: AnyFirebaseLog
): log is FirebaseLogsMarketplacePurchaseInterface => {
  return (log as FirebaseLogsMarketplacePurchaseInterface).type === "marketplace_purchase";
};

export const isFirebaseLogsPlaylist = (
  log: AnyFirebaseLog
): log is FirebaseLogsPlaylistInterface => {
  return (log as FirebaseLogsPlaylistInterface).type === "playlist_created";
};

export const isFirebaseLogsExamPassed = (
  log: AnyFirebaseLog
): log is FirebaseLogsExamPassedInterface => {
  return (log as FirebaseLogsExamPassedInterface).type === "journey_exam_passed";
};

export const isFirebaseLogsRoadmapStep = (
  log: AnyFirebaseLog
): log is FirebaseLogsRoadmapStepInterface => {
  return (log as FirebaseLogsRoadmapStepInterface).type === "roadmap_step_completed";
};

export const isFirebaseLogsRoadmapPublished = (
  log: AnyFirebaseLog
): log is FirebaseLogsRoadmapPublishedInterface => {
  return (log as FirebaseLogsRoadmapPublishedInterface).type === "roadmap_published";
};

export const isFirebaseLogsGoalCompleted = (
  log: AnyFirebaseLog
): log is FirebaseLogsGoalCompletedInterface => {
  return (log as FirebaseLogsGoalCompletedInterface).type === "exercise_goal_completed";
};

export const isFirebaseLogsGoalCreated = (
  log: AnyFirebaseLog
): log is FirebaseLogsGoalCreatedInterface => {
  return (log as FirebaseLogsGoalCreatedInterface).type === "exercise_goal_created";
};

export const isFirebaseLogsGuildLevel = (
  log: AnyFirebaseLog
): log is FirebaseLogsGuildLevelInterface => {
  return (log as FirebaseLogsGuildLevelInterface).type === "guild_level_up";
};

export const isFirebaseLogsDuelResult = (
  log: AnyFirebaseLog
): log is FirebaseLogsDuelResultInterface => {
  return (log as FirebaseLogsDuelResultInterface).type === "duel_result";
};

export const isFirebaseLogsDuelWaiting = (
  log: AnyFirebaseLog
): log is FirebaseLogsDuelWaitingInterface => {
  return (log as FirebaseLogsDuelWaitingInterface).type === "duel_waiting";
};

/**
 * A "someone is waiting" row whose ticket has lapsed. The server deletes the row
 * when the ticket goes, but the sweep runs every ten minutes — until then the
 * feed must not offer a duel nobody is waiting for.
 */
export const isExpiredDuelWaiting = (log: AnyFirebaseLog, now: number): boolean =>
  isFirebaseLogsDuelWaiting(log) && log.expiresAt <= now;

export const isFirebaseLogsSupportAsk = (
  log: AnyFirebaseLog
): log is FirebaseLogsSupportAskInterface => {
  return (log as FirebaseLogsSupportAskInterface).type === "support_ask_update";
};

export const isFirebaseLogsDonation = (
  log: AnyFirebaseLog
): log is FirebaseLogsDonationInterface => {
  return (log as FirebaseLogsDonationInterface).type === "donation_received";
};

export const isFirebaseLogsPlayerJoined = (
  log: AnyFirebaseLog
): log is FirebaseLogsPlayerJoinedInterface => {
  return (log as FirebaseLogsPlayerJoinedInterface).type === "player_joined";
};

export const isFirebaseLogsDiscordPromo = (
  log: AnyFirebaseLog
): log is FirebaseLogsDiscordPromoInterface => {
  return (log as FirebaseLogsDiscordPromoInterface).type === "discord_promo";
};

export type LogActivityType =
  | "song"
  | "recording"
  | "dailyQuest"
  | "caseOpen"
  | "marketplace"
  | "marketplacePurchase"
  | "playlist"
  | "topPlayers"
  | "examPassed"
  | "roadmapStep"
  | "roadmapPublished"
  | "goalCompleted"
  | "goalCreated"
  | "supportAsk"
  | "donationReceived"
  | "guildLevel"
  | "duelResult"
  | "duelWaiting"
  | "playerJoined"
  | "discordPromo"
  | "exercisePlan"
  | "exercise";

/** Classifies a log entry into a coarse activity type used for rendering and Fame rewards. */
export const getLogActivityType = (log: AnyFirebaseLog): LogActivityType => {
  if (isFirebaseLogsSongs(log)) return "song";
  if (isFirebaseLogsTopPlayers(log)) return "topPlayers";
  if (isFirebaseLogsRecording(log)) return "recording";
  if (isFirebaseLogsDailyQuest(log)) return "dailyQuest";
  if (isFirebaseLogsCaseOpen(log)) return "caseOpen";
  if (isFirebaseLogsMarketplace(log)) return "marketplace";
  if (isFirebaseLogsMarketplacePurchase(log)) return "marketplacePurchase";
  if (isFirebaseLogsPlaylist(log)) return "playlist";
  if (isFirebaseLogsExamPassed(log)) return "examPassed";
  if (isFirebaseLogsRoadmapStep(log)) return "roadmapStep";
  if (isFirebaseLogsRoadmapPublished(log)) return "roadmapPublished";
  if (isFirebaseLogsGoalCompleted(log)) return "goalCompleted";
  if (isFirebaseLogsGoalCreated(log)) return "goalCreated";
  if (isFirebaseLogsSupportAsk(log)) return "supportAsk";
  if (isFirebaseLogsDonation(log)) return "donationReceived";
  if (isFirebaseLogsGuildLevel(log)) return "guildLevel";
  if (isFirebaseLogsDuelResult(log)) return "duelResult";
  if (isFirebaseLogsDuelWaiting(log)) return "duelWaiting";
  if (isFirebaseLogsPlayerJoined(log)) return "playerJoined";
  if (isFirebaseLogsDiscordPromo(log)) return "discordPromo";
  return (log as FirebaseLogsInterface).planId ? "exercisePlan" : "exercise";
};

/** Coarser grouping category: case openings and marketplace listings/purchases are all
 * guitar-arsenal activity, so they're bucketed together in the feed even though they render
 * differently. An exam pass is likewise bucketed with the practice-session log the exam
 * auto-submits right before it — same user, same moment — so they land in one card instead of two. */
export type LogGroupType =
  | Exclude<LogActivityType, "caseOpen" | "marketplace" | "marketplacePurchase" | "examPassed" | "roadmapStep" | "goalCompleted">
  | "arsenal";

export const getLogGroupType = (log: AnyFirebaseLog): LogGroupType => {
  const type = getLogActivityType(log);
  if (type === "caseOpen" || type === "marketplace" || type === "marketplacePurchase") return "arsenal";
  // A finished roadmap step lands in the same card as the practice that finished it.
  if (type === "examPassed" || type === "roadmapStep" || type === "goalCompleted") return "exercisePlan";
  return type;
};

const getLogUid = (log: AnyFirebaseLog): string | undefined => (log as { uid?: string }).uid;

/**
 * The calendar day a log belongs to, in UTC. Deliberately not the viewer's timezone: the feed and
 * `/api/logs/react` both group by this key, and a browser in UTC+2 disagreeing with the server
 * about where the day ends would price the same row two different ways.
 */
export const getLogDayKey = (log: AnyFirebaseLog): string => {
  const raw =
    (log as { timestamp?: string | number | Date; data?: string }).timestamp ??
    (log as { data?: string }).data;
  const date = new Date(raw as string | number | Date);

  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

/**
 * Key donations gather under: the donor and the day. Anonymous donations — the ones no account was
 * matched to by email — have no donor to gather under and stay one card each, exactly as before.
 */
const getDonationGroupKey = (log: AnyFirebaseLog): string | null => {
  if (!isFirebaseLogsDonation(log) || !log.uid) return null;

  return `${log.uid}:${getLogDayKey(log)}`;
};

export interface LogGroup<T extends AnyFirebaseLog = AnyFirebaseLog> {
  type: LogGroupType;
  uid?: string;
  logs: T[];
}

/**
 * Groups consecutive logs of the same activity category performed by the same user into a single
 * visual group. A different category or a different user's log breaks the group — logs that have
 * no owning user (e.g. season top-players digests) are never grouped together.
 *
 * Donations are the one exception to "consecutive": a donor's coffees from the same day gather
 * into one card wherever they land in the feed, because two donations hours apart are still the
 * same day's support and their Fame is meant to stack into a single amount.
 */
export const groupConsecutiveLogs = <T extends AnyFirebaseLog>(logs: T[]): LogGroup<T>[] => {
  const groups: LogGroup<T>[] = [];
  const donationGroups = new Map<string, LogGroup<T>>();

  for (const log of logs) {
    const type = getLogGroupType(log);
    const uid = getLogUid(log);
    const donationKey = getDonationGroupKey(log);

    if (donationKey) {
      const donationGroup = donationGroups.get(donationKey);

      if (donationGroup) {
        donationGroup.logs.push(log);
      } else {
        const group: LogGroup<T> = { type, uid, logs: [log] };
        donationGroups.set(donationKey, group);
        groups.push(group);
      }
      continue;
    }

    const previousGroup = groups[groups.length - 1];

    if (previousGroup && uid && previousGroup.type === type && previousGroup.uid === uid) {
      previousGroup.logs.push(log);
    } else {
      groups.push({ type, uid, logs: [log] });
    }
  }

  return groups;
};

/**
 * Drops the group the feed window cut in half.
 *
 * Grouping only sees the logs it was handed, so when older logs exist below the cutoff the last
 * group can be missing members that sit just past it — and with them everything those members
 * carry: the reaction written to the group's true oldest log, and the practice time that prices
 * the row. `/api/logs/react` rebuilds the whole group from Firestore, so a half-group renders a
 * state the server disagrees with: "Motivate" offered to someone who already motivated it, a
 * short Fame total, and a click that silently withdraws the earlier reaction. Every other group
 * is bounded on both sides by a real group break, so only the tail is at risk.
 */
export const dropIncompleteTailGroup = <T extends AnyFirebaseLog>(
  groups: LogGroup<T>[],
  hasOlderLogs: boolean
): LogGroup<T>[] =>
  hasOlderLogs && groups.length > 1 ? groups.slice(0, -1) : groups;
