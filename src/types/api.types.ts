import type { AchievementList } from "feature/achievements/types";
import type { GuildBadge } from "feature/guilds/types/guild.types";
import type {
  ReportDataInterface,
  ReportFormikInterface,
} from "feature/user/view/ReportView/ReportView.types";
import type { SignUpCredentials } from "feature/user/view/SingupView/SingupView";
import type { IdTokenResult } from "firebase/auth";
import type { Timestamp } from "firebase/firestore";
import type { FameDayState } from "utils/gameLogic/calculateSessionFame";
import type { StreakHoliday } from "utils/gameLogic/streakHolidays";

// Challenges removed

export type DailyQuestTaskType =
  | 'rate_song'
  | 'add_want_to_learn'
  | 'practice_any_song'
  | 'healthy_habits'
  | 'auto_plan'
  | 'practice_plan'
  | 'practice_total_time'
  | 'practice_technique_time'
  | 'practice_specific_exercise'
  | 'practice_theory_time'
  | 'practice_hearing_time'
  | 'practice_creativity_time'
  | 'creativity_focus'
  | 'long_session'
  | 'well_rounded'
  | 'two_categories_min'
  | 'balanced_session'
  | 'rate_multiple_songs'
  | 'complete_two_plans'
  | 'improve_skill'
  | 'practice_three_exercises'
  // Tool quests — each belongs to one feature (see dailyQuest.features).
  | 'goal_run'
  | 'calendar_tick'
  | 'rotation_item'
  | 'journey_step'
  | 'roadmap_step'
  | 'tempo_cleared'
  | 'daily_exercise'
  | 'duel_run'
  | 'boss_attempt'
  | 'challenge_play'
  | 'guild_contribution'
  | 'ear_round';

/**
 * A part of the app a daily quest can be about. The quest generator draws its
 * tool quests from the ones the player actually uses (`featureUse`).
 */
export type QuestFeature =
  | 'goals'
  | 'calendar'
  | 'rotation'
  | 'plans'
  | 'songs'
  | 'journey'
  | 'roadmap'
  | 'trees'
  | 'daily'
  | 'duels'
  | 'bosses'
  | 'challenge'
  | 'guild'
  | 'ear'
  | 'habits';

/**
 * Per feature, the `sessionCount` at which the player last used it.
 * `sessionCount` grows once per day with a report, so it is a counter of active
 * days: "used in the last 30 active days" is `sessionCount - featureUse[f] < 30`.
 */
export type FeatureUseMap = Partial<Record<QuestFeature, number>>;

/** Why a task is in today's set — read by the Home card to say so. */
export type DailyQuestSlot = 'core' | 'tool' | 'discover' | 'comeback';

export type DailyQuestCategory = 'technique' | 'theory' | 'hearing' | 'creativity';

/** Minutes practiced today per category — only categories actually practiced. */
export type DailyQuestCategoryMinutes = Partial<Record<DailyQuestCategory, number>>;

export interface DailyQuestTask {
  id: string;
  type: DailyQuestTaskType;
  title: string;
  isCompleted: boolean;
  progress: number;
  target: number;
  exerciseId?: string;
  /**
   * Only on the multi-category tasks (`well_rounded`, `two_categories_min`).
   * Their progress counts *distinct* categories, so it cannot be a running sum
   * of what each session reported — see `dailyQuest.categories`.
   */
  categoryMinutes?: DailyQuestCategoryMinutes;
  /** The feature a tool quest was drawn from. Absent on practice quests. */
  feature?: QuestFeature;
  slot?: DailyQuestSlot;
}

export interface DailyQuest {
  date: string;
  tasks: DailyQuestTask[];
  isRewardClaimed: boolean;
  /** Features today's set was drawn from, so tomorrow's set can skip them. */
  features?: QuestFeature[];
  /** The one swap a day has been used. */
  rerolled?: boolean;
}

/**
 * Which of the optional emails the player keeps on. These only matter once they
 * agreed to email at all (`EmailConsent`) — a missing key means "not turned off".
 */
export interface EmailNotificationPreferences {
  /** Daily streak / "come back and practice" reminder emails */
  streakReminders: boolean;
  /** Season start, ending-soon and results emails */
  seasonUpdates: boolean;
  /** An occasional roundup of what's new at Riff Quest */
  productUpdates: boolean;
  /** Another player challenged you to a duel (at most one a day) */
  duelChallenges: boolean;
}

/** Where the player answered: the sign-up checkbox, the one-time prompt, or Settings. */
export type EmailConsentSource = "signup" | "prompt" | "settings";

/**
 * The player's answer to "may we email you?". No record means they were never
 * asked — accounts older than the question, and Google sign-ups — and nothing
 * optional is sent until they answer. Account emails (welcome, password reset,
 * email change) do not depend on it.
 */
export interface EmailConsent {
  granted: boolean;
  source: EmailConsentSource;
  /** Server time of the answer; not carried in the client copy. */
  updatedAt?: Timestamp | null;
}

export interface UserDataInterface {
  userInfo: {
    displayName: string;
    avatar: string;
    soundCloudLink?: string;
    youTubeLink?: string;
    band?: string;
    selectedGuitar?: number | string;
    selectedGuitarYear?: number;
    selectedGuitarCountry?: string;
    emailNotifications?: EmailNotificationPreferences;
    emailConsent?: EmailConsent | null;
    favoritePlanIds?: string[];
    favoriteExerciseIds?: string[];
    favoriteSongIds?: string[];
  };
  userAuth: string;
  currentUserStats: StatisticsDataInterface;
}

export interface FetchedReportDataInterface {
  currentUserStats: StatisticsDataInterface;
  previousUserStats: StatisticsDataInterface;
  raitingData: ReportDataInterface;
}

export interface StatisticsTime {
  technique: number;
  theory: number;
  hearing: number;
  creativity: number;
  longestSession: number;
}

export interface StatisticsDataInterface {
  time: StatisticsTime;
  lvl: number;
  currentLevelMaxPoints: number;
  points: number;
  sessionCount: number;
  habitsCount: number;
  dayWithoutBreak: number;
  maxPoints: number;
  achievements: AchievementList[];
  actualDayWithoutBreak: number;
  lastReportDate: string;
  /**
   * Streak as the app actually displays it — derived from the local-time
   * activity log on the client and persisted here on every report.
   *
   * `actualDayWithoutBreak` above is a counter mutated from a single stored date
   * and a past timezone slip pins it to the wrong calendar day for good (see
   * getReconciledStreak). Consumers that cannot load the activity log — the
   * reminder cron, the Discord feed — read this instead, so they quote the same
   * number the user is looking at.
   */
  streakDays?: number;
  /** The user's local calendar day of the last practice, `YYYY-MM-DD`. */
  lastPracticeLocalDay?: string;
  /** IANA zone reported by the browser on the last report, e.g. "Europe/Warsaw". */
  timeZone?: string;
  /** UTC hour bucket the streak reminder cron picks this user up on. */
  reminderHourUtc?: number;
  /**
   * One missed day a week does not break the streak (see getStreakWalk). A
   * player setting; absent means on, so only an explicit `false` turns it off.
   */
  streakRestDays?: boolean;
  /**
   * Planned holidays, local `YYYY-MM-DD` ranges, oldest first (see
   * utils/gameLogic/streakHolidays). Kept for good: past ones still carry the
   * streak they bridged.
   */
  streakHolidays?: StreakHoliday[];
  /** Daily practice goal in minutes (Home's "This week" line); absent means 15. */
  dailyGoalMinutes?: number;
  guitarStartDate: Timestamp | null;
  songLists?: {
    wantToLearn: string[];
    learned: string[];
    learning: string[];
  };
  skills?: {
    unlockedSkills: {
      [key: string]: number;
    };
    /** All-time practice per guitar skill, in ms. Tracked from 2026-10-31 on. */
    timeSpent?: {
      [key: string]: number;
    };
  };
  dailyQuest?: DailyQuest | null;
  /** Which features the player used, and when — see `FeatureUseMap`. */
  featureUse?: FeatureUseMap;
  fame?: number;
  /** Daily fame counter — fame scales on a curve over the day's total practice
   * time, so the payout needs to know how much of today is already paid for. */
  fameDay?: FameDayState | null;
  availablePoints?: {
    technique: number;
    theory: number;
    hearing: number;
    creativity: number;
  };
}

export interface TimerInterface {
  technique: number;
  theory: number;
  hearing: number;
  creativity: number;
}

interface ReportTimeData {
  techniqueTime: number;
  theoryTime: number;
  hearingTime: number;
  creativityTime: number;
  sumTime: number;
}
export interface ReportListInterface {
  points: number;
  date: Date;
  totalTime: number;
  exceriseTitle?: string;
  isDateBackReport: string;
  timeSumary?: ReportTimeData;
  planId?: string;
}

interface UserSliceProviderData {
  providerId: string | null;
  uid: string | null;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}
/**
 * What a player is practicing right now — published to their presence entry, where the "Live now"
 * row shows it. The ids let other players open the same thing. Players on an older build send
 * only the titles. Every field must be defined: the Realtime Database rejects `undefined`.
 */
export interface CurrentActivityInterface {
  planTitle: string;
  exerciseTitle: string;
  category?: string;
  timestamp: number;
  planId?: string;
  /** The catalog exercise being played. */
  exerciseId?: string;
  /** Every exercise of the session, so a routine outside the catalog can be opened. */
  exerciseIds?: string[];
  songId?: string;
  /** YouTube id of an AI Coach lesson being practiced along to. */
  lessonVideoId?: string;
  /**
   * When the whole session began. `timestamp` moves with every exercise of a plan; this one
   * does not, so live motivations count once per session rather than once per exercise.
   */
  sessionStartedAt?: number;
}

export interface userSliceInitialState {
  userAuth: string | null;
  userInfo: {
    displayName?: string;
    avatar?: string;
    createdAt?: Timestamp;
    soundCloudLink?: string;
    youTubeLink?: string;
    band?: string;
    selectedGuitar?: number | string;
    selectedGuitarYear?: number;
    selectedGuitarCountry?: string;
    /** Denormalised guild kit, so the chat can stamp it onto a message. */
    guildBadge?: GuildBadge;
    role?: "admin" | "pro" | "master" | "user";
    premiumUntil?: string | null; // ISO date string, null = no expiry (forever)
    feedbackAskedAt?: Timestamp | null;
    feedbackDismissCount?: number;
    feedbackLastDismissedAt?: Timestamp | null;
    supportAskLastShownAt?: Timestamp | null;
    supportAskLastShownSessionCount?: number;
    supportAskDismissCount?: number;
    supportAskLastDismissedAt?: Timestamp | null;
    emailNotifications?: EmailNotificationPreferences;
    emailConsent?: EmailConsent | null;
    favoritePlanIds?: string[];
    favoriteExerciseIds?: string[];
    favoriteSongIds?: string[];
  } | null;
  timer: TimerInterface;
  currentActivity: CurrentActivityInterface | null;
  isLoggedOut: true | null;
  autoLogInFailed?: boolean;
  /** The profile came from the last visit's saved copy and is not confirmed yet. */
  isUserSnapshot?: boolean;
  currentUserStats: StatisticsDataInterface | null;
  previousUserStats: StatisticsDataInterface | null;
  raitingData: ReportDataInterface | null;
  isFetching: "google" | "email" | "createAccount" | "updateData" | null;
  providerData: UserSliceProviderData;
}

export interface updateUserInterface extends SignUpCredentials {
  newEmail?: string;
  newPassword?: string;
}

export interface updateReprotInterface {
  token: IdTokenResult;
  inputData: ReportFormikInterface;
}

type MediaType = "youTubeLink" | "soundCloudLink" | "band";

export interface updateSocialInterface {
  value: string;
  type: MediaType;
}

export interface SeasonDataInterface {
  name: string;
  seasonId: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  winners?: {
    first: string;
    second: string;
    third: string;
  };
}

interface SeasonalStatsInterface extends StatisticsDataInterface {
  seasonId: string;
}
