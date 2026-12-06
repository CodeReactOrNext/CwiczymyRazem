import type { AchievementList } from "feature/achievements/types";
import type { EffectInventoryItem, InventoryItem } from "feature/arsenal/types/arsenal.types";
import type { TopPlayerData } from "feature/discordBot/services/topPlayersService";
import type { DuelCategory } from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import type { GuildBadge } from "feature/guilds/types/guild.types";
import type { OwnedComponent } from "feature/guitarBuilder/types/guitarBuilder.types";
import type { SupportVariantId } from "feature/support/content/supportVariants";
import type { ReportSongEntry } from "feature/user/view/ReportView/ReportView.types";

/**
 * Fame each reactor was actually granted when they motivated this log, keyed by their uid.
 * Written only by `/api/logs/react` (Admin SDK) — a record of what was paid out, even if the row's
 * grouping — and therefore its current payout — changed since. Reactions can't be undone.
 */
export type LogReactionFame = Record<string, number>;

export type FirebaseLogsSongsStatuses =
  | "learned"
  | "wantToLearn"
  | "learning"
  | "added"
  | "difficulty_rate";

export interface FirebaseLogsSongsInterface {
  uid: string;
  data: string;
  userName: string;
  songTitle: string;
  songArtist: string;
  songId?: string;
  difficulty_rate?: number;
  status: FirebaseLogsSongsStatuses;
  avatarUrl: string | undefined;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  timestamp: string | number | Date;
}

export interface FirebaseUserExceriseLog {
  /** Firestore doc id (reportDate ISO string) — needed to edit/delete a report. */
  id?: string;
  description?: string;
  reportDate: any;
  bonusPoints: {
    additionalPoints: number;
    habitsCount: number;
    multiplier: number;
    streak: number;
    time: number;
    timePoints: number;
  };
  totalPoints: number;
  exceriseTitle: string;
  isDateBackReport: string;
  timeSumary: {
    techniqueTime: number;
    theoryTime: number;
    hearingTime: number;
    creativityTime: number;
    sumTime: number;
  };
  avatarUrl: string | undefined;
  planId?: string | null;
  songId?: string;
  songTitle?: string;
  songArtist?: string;
  /**
   * Full breakdown of a multi-song session. Absent on single-song and older
   * reports, where `songId`/`songTitle`/`songArtist` alone describe the session.
   */
  songs?: ReportSongEntry[];
}

export interface FirebaseLogsInterface {
  timestamp: string | number | Date;
  uid: string;
  data: string;
  userName: string;
  newAchievements: AchievementList[];
  newLevel: {
    isNewLevel: boolean;
    level: number;
  };
  points: number;
  streak?: number;
  /**
   * Set only on the session that moved the streak onto a feed milestone (see
   * `isFeedStreakMilestone`) — the number of days reached. Absent on every other log.
   */
  streakMilestone?: number;
  timeSumary: {
    techniqueTime: number;
    theoryTime: number;
    hearingTime: number;
    creativityTime: number;
    sumTime: number;
  };
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  planId?: string | null;
  songId?: string;
  songTitle?: string;
  songArtist?: string;
  /**
   * Every song of a multi-song session with its own slice of the time. Absent on
   * single-song and older logs, where `songId`/`songTitle`/`songArtist` — the
   * session's primary song — describe the whole session.
   */
  songs?: ReportSongEntry[];
  /** The session's own name: a plan title, an exercise title, "Song: …". */
  exerciseTitle?: string;
  /**
   * Ids of the exercises the session ran, in order — what lets another player open a routine that
   * isn't in the catalog (someone's own plan, an auto plan). Absent on older logs.
   */
  exerciseIds?: string[];
  /** YouTube id of the lesson an AI Coach lesson session ("Lesson: …") practiced along to. */
  lessonVideoId?: string;
  skillPointsGained?: Record<string, number>;
  newRecords?: {
    maxPoints?: boolean;
    longestSession?: boolean;
    maxStreak?: boolean;
    newLevel?: boolean;
  };
  exerciseRecords?: {
    micHighScore?: { exerciseTitle: string; score: number; accuracy: number };
    earTrainingHighScore?: { exerciseTitle: string; score: number };
  };
  micPerformance?: {
    score: number;
    accuracy: number;
    /**
     * Tempo the run was played at, speed multiplier included. Absent on logs
     * written before tempo was recorded and on exercises with no metronome.
     */
    bpm?: number;
    /**
     * 1-based place on the exercise leaderboard when this score was reported.
     * A snapshot, not a live standing — later runs by other players move it.
     */
    rank?: number;
  };
  earTrainingPerformance?: {
    score: number;
    /**
     * 1-based place on the exercise leaderboard when this score was reported.
     * A snapshot, not a live standing — later runs by other players move it.
     */
    rank?: number;
  };
  /** A boss fight that got past at least one phase — see LoggedBossRun. */
  bossRun?: LoggedBossRun;
}

/** A boss fight's session in the feed: the furthest phase it cleared, 1-based. */
export interface LoggedBossRun {
  bossId: string;
  phase: number;
}

interface FirebaseLogsAchievementsInterface {
  uid: string;
  userName: string;
  achievements: AchievementList[];
  timestamp: string | number | Date;
  data?: string;
  avatarUrl: string | null;
}

interface FirebaseLogsLvlInterface {
  uid: string;
  userName: string;
  lvl: number;
  timestamp: string | number | Date;
  data?: string;
  avatarUrl: string | null;
}

export interface FirebaseLogsTopPlayersInterface {
  type: "top_players_update";
  data: string;
  topPlayers: TopPlayerData[];
  message: string;
  daysLeftInSeason?: number;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  timestamp: string | number | Date;
}

export interface FirebaseLogsRecordingsInterface {
  uid: string;
  userName: string;
  userAvatarUrl?: string | null; // Denormalized for display
  videoUrl: string;
  recordingId?: string | null;
  recordingTitle: string;
  recordingDescription: string;
  songTitle?: string | null;
  songArtist?: string | null;
  timestamp: string | number | Date;
  type: "recording_added";
  data: string; // Generic data field if needed, or url
  avatarUrl: string | undefined | null; // For consistency with other logs
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

export interface FirebaseLogsPlaylistInterface {
  type: "playlist_created";
  uid: string;
  userName: string;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  timestamp: string | number | Date;
  data: string;
  playlistId: string;
  playlistName: string;
  playlistKind: "playlist" | "path" | "top";
  songCount: number;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/** Still written, because guild quests count them, but kept off the Activity feed (isHiddenFromFeed). */
export interface FirebaseLogsDailyQuestInterface {
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  type: "daily_quest_completed";
  data: string;
  points: number;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

export interface FirebaseLogsExamPassedInterface {
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  type: "journey_exam_passed";
  data: string;
  moduleId: string;
  moduleTitle: string;
  stepId: string;
  stepTitle: string;
  stars: 1 | 2 | 3;
  accuracy: number;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/** An exercise goal reached — the target tempo played clean enough times in goal mode. */
export interface FirebaseLogsGoalCompletedInterface {
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  type: "exercise_goal_completed";
  data: string;
  goalId: string;
  exerciseId: string;
  exerciseTitle: string;
  targetBpm: number;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/**
 * An exercise goal set: the tempo the player starts the ladder at and the one they're after.
 * No longer written — kept so the feed can recognise and hide the old ones (isHiddenFromFeed).
 */
export interface FirebaseLogsGoalCreatedInterface {
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  type: "exercise_goal_created";
  data: string;
  goalId: string;
  exerciseId: string;
  exerciseTitle: string;
  startBpm: number;
  targetBpm: number;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/** A step of a Mastery Roadmap crossing into "done". */
export interface FirebaseLogsRoadmapStepInterface {
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  type: "roadmap_step_completed";
  data: string;
  roadmapId: string;
  roadmapTitle: string;
  phaseTitle: string;
  stepId: string;
  stepTitle: string;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/**
 * A player's roadmap going up on the Players board, for everyone to start. One per roadmap: the
 * document id is `roadmap-published-{roadmapId}`, so taking it private and public again posts
 * nothing new. Written only by the server (lib/roadmaps/roadmapPublishedLog).
 */
export interface FirebaseLogsRoadmapPublishedInterface {
  type: "roadmap_published";
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  data: string;
  roadmapId: string;
  roadmapTitle: string;
  level: string;
  stepCount: number;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/**
 * A new player finishing onboarding — the feed's "say hi" row, answered with Motivate. One per
 * account: the document id is `welcome-{uid}`. Written only by `/api/logs/player-joined`.
 */
export interface FirebaseLogsPlayerJoinedInterface {
  type: "player_joined";
  uid: string;
  userName: string;
  timestamp: string | number | Date;
  data: string;
  /** What they said they came for in onboarding (`plans`, `songs`, …), when they picked one. */
  goal: string | null;
  /** Title of the plan they started with, when the goal was a plan. */
  planTitle: string | null;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/**
 * A guild moving up a level — a quest cleared. Guild-wide, so no `uid`: nobody
 * owns the row, it never groups with anything and has nothing to motivate.
 * Written only by the server when a quest is banked (see lib/guild/guildLevelLog).
 */
export interface FirebaseLogsGuildLevelInterface {
  type: "guild_level_up";
  data: string;
  timestamp: string | number | Date;
  guildId: string;
  guildName: string;
  guildBadge: GuildBadge;
  level: number;
  previousLevel: number;
  /** Names of the quests that got it there, at most five. */
  quests: string[];
  questsCleared: number;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/** One side of a settled duel, as the feed row prints it. */
export interface FirebaseLogsDuelPlayer {
  userId: string;
  displayName: string;
  avatar: string;
  bestScore: number;
  ratingBefore: number;
  ratingAfter: number;
}

/**
 * A duel settling — who beat whom, with both best scores and the rating moves.
 * Belongs to neither player, so no `uid`: it never groups and has nothing to
 * motivate. Written only by the server in the transaction that settles the duel
 * (see lib/duels/duelResultLog); a duel nobody played leaves no row.
 */
export interface FirebaseLogsDuelResultInterface {
  type: "duel_result";
  data: string;
  timestamp: string | number | Date;
  duelId: string;
  exerciseId: string;
  exerciseTitle: string;
  kind: "win" | "walkover" | "draw";
  /** The winner first; on a draw, in the order they were paired. */
  players: [FirebaseLogsDuelPlayer, FirebaseLogsDuelPlayer];
  /** A challenge between two players who chose each other — no rating moved. */
  friendly?: boolean;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

/**
 * Somebody waiting in the duel queue for an opponent — the feed's "join a duel"
 * row. Anonymous on purpose: every signed-in player can read `logs`, so the
 * waiting player's id must never land here. Written when the ticket is queued
 * and deleted when it is paired, cancelled or expires (see lib/duels/duelWaitingLog).
 */
export interface FirebaseLogsDuelWaitingInterface {
  type: "duel_waiting";
  data: string;
  timestamp: string | number | Date;
  ticketId: string;
  /** When the ticket lapses (ms) — past it the row is stale even if the cron has not swept it yet. */
  expiresAt: number;
  /** The duel groups the waiting player picked — absent when they take any. */
  categories?: DuelCategory[];
  /** The league they wait in — only that league can pair with them. Absent on rows from before the leagues. */
  league?: DuelLeague;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

export interface FirebaseLogsMarketplaceInterface {
  type: "marketplace_listing";
  uid: string;
  userName: string;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  timestamp: string | number | Date;
  data: string;
  itemType: "guitar" | "effect";
  itemName: string;
  itemBrand: string;
  itemRarity: string;
  itemImageId: number | string;
  price: number;
  /** Full rolled instance — drives the card tooltip + level. */
  rolledItem?: InventoryItem | EffectInventoryItem;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

export interface FirebaseLogsMarketplacePurchaseInterface {
  type: "marketplace_purchase";
  /** Buyer — the log belongs to them, so they're the one who can't motivate it. */
  uid: string;
  userName: string;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  timestamp: string | number | Date;
  data: string;
  sellerId: string;
  sellerName: string;
  itemType: "guitar" | "effect";
  itemName: string;
  itemBrand: string;
  itemRarity: string;
  itemImageId: number | string;
  price: number;
  /** Full transferred instance — drives the card tooltip + level. */
  rolledItem?: InventoryItem | EffectInventoryItem;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}

export interface FirebaseLogsSupportAskInterface {
  type: "support_ask_update";
  data: string;
  variant: SupportVariantId;
  raisedThisMonth: number;
  monthlyGoal: number;
  totalRaised: number;
  supporters: number;
  nextTierLabel?: string | null;
  nextTierAmountToGo?: number | null;
  /** Absent on logs written before the roadmap-momentum variant existed. */
  tiersFunded?: number | null;
  tiersTotal?: number | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  timestamp: string | number | Date;
}

/**
 * The occasional "come hang out on Discord" card. Nobody owns it, so it never groups and has
 * nothing to motivate. Written only by `/api/discord-promo-update` (cron).
 */
export interface FirebaseLogsDiscordPromoInterface {
  type: "discord_promo";
  data: string;
  /** Which joke the card tells — an index into `discordPromoVariants`. */
  variant: number;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  timestamp: string | number | Date;
}

export interface FirebaseLogsDonationInterface {
  type: "donation_received";
  data: string;
  supporterName?: string | null;
  amount: number;
  kind: "one_off" | "recurring";
  /** A membership's later month, not its start — the donor was already a monthly supporter. */
  renewal?: boolean;
  /**
   * Account behind the donation, matched by the address Buy Me a Coffee sent. Absent when the
   * donation was anonymous or nobody signed up with that address yet — such a card stays the
   * plain announcement it always was: no player attached, no pin, nothing to motivate.
   */
  uid?: string;
  userName?: string;
  avatarUrl?: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
  timestamp: string | number | Date;
}

export interface FirebaseLogsCaseOpenInterface {
  type: "case_open";
  uid: string;
  userName: string;
  avatarUrl: string | null;
  userAvatarFrame?: number;
  guildBadge?: GuildBadge | null;
  timestamp: string | number | Date;
  data: string;
  caseType: string;
  caseName: string;
  /** "component" = a Guitar Builder part; then `itemImageId` is its def id and `component` is set. */
  itemType: "guitar" | "effect" | "component";
  itemName: string;
  itemBrand: string;
  itemRarity: string;
  itemImageId: number | string;
  /** Full rolled instance — drives the proper card tooltip + level. Optional on legacy logs. */
  rolledItem?: InventoryItem | EffectInventoryItem;
  /** The dropped Builder part, level included. Only on `itemType: "component"`. */
  component?: OwnedComponent;
  id?: string;
  reactions?: string[];
  reactionFame?: LogReactionFame;
}