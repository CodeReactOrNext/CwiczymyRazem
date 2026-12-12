import { getReachedFeedStreakMilestone } from "constants/streakMilestones";
import { summarizeArsenal } from "feature/arsenal/data/arsenalSummary";
import { getRigLevel } from "feature/arsenal/data/rigLevel";
import { getChainFameRate } from "feature/arsenal/data/signalChain";
import {
  buildRigTraitContext,
  getRigTraitPayout,
} from "feature/arsenal/data/traitEval";
import { sanitizeCourseSession } from "feature/courses/utils/courseSession";
import { firebaseAddLogReport } from "feature/logs/services/addLogReport.service";
import { invalidateActivityLogsCache } from "feature/logs/services/getUserRaprotsLogs.service";
import {
  sanitizeBossRun,
  sanitizeLessonVideoId,
  sanitizeLoggedExerciseIds,
} from "feature/logs/utils/loggedPractice";
import {
  firebaseGetUserData,
  firebaseSetUserExerciseRaprot,
} from "feature/report/services/setUserExerciseRaport";
import { firebaseUpdateUserStats } from "feature/report/services/updateUserStats";
import { buildLastPracticedUpdate } from "feature/rotation/utils/lastPracticed";
import type {
  ReportFormikInterface,
  ReportSongEntry,
} from "feature/user/view/ReportView/ReportView.types";
import { FieldValue } from "firebase-admin/firestore";
import {
  ACHIEVEMENT_STATS_PATH,
  countsAsPlayer,
} from "lib/achievements/achievementStats";
import { buildAchievementStatsUpdate } from "lib/achievements/achievementStatsUpdate";
import { saveCourseSession } from "lib/courses/courseSessions";
import { recordPlanPlay } from "lib/exercisePlans/planEngagement";
import { getUserSongListsAdmin } from "lib/report/userSongLists";
import { readRewardLedger } from "lib/rewards/rewardLedger";
import { ensureCurrentSeason } from "lib/seasons/ensureCurrentSeason";
import type { StatisticsDataInterface } from "types/api.types";
import { firestore } from "utils/firebase/api/firebase.config";
import { calculateSessionFame } from "utils/gameLogic/calculateSessionFame";
import { reportUpdateUserStats } from "utils/gameLogic/reportUpdateUserState";

export interface SongListInterface {
  wantToLearn: string[];
  learned: string[];
  learning: string[];
}

/** The game logic refused the report — the route answers it with a 500. */
export class ReportProcessingError extends Error {}

/** Matches `MAX_SESSION_SONGS` in the form — keeps one report doc a sane size. */
const MAX_REPORT_SONGS = 20;
const MAX_SONG_TEXT_LENGTH = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The per-song breakdown of a multi-song session comes straight from the
 * client, so it is rebuilt field by field before it can reach Firestore.
 */
const sanitizeReportSongs = (value: unknown) => {
  if (!Array.isArray(value)) return undefined;

  const songs = value
    .filter(
      (entry): entry is Record<string, unknown> =>
        !!entry && typeof entry === "object",
    )
    .map((entry) => ({
      songId: typeof entry.songId === "string" ? entry.songId : "",
      songTitle:
        typeof entry.songTitle === "string"
          ? entry.songTitle.slice(0, MAX_SONG_TEXT_LENGTH)
          : "",
      songArtist:
        typeof entry.songArtist === "string"
          ? entry.songArtist.slice(0, MAX_SONG_TEXT_LENGTH)
          : "",
      practiceMs:
        typeof entry.practiceMs === "number" &&
        Number.isFinite(entry.practiceMs)
          ? Math.min(Math.max(Math.round(entry.practiceMs), 0), DAY_MS)
          : 0,
    }))
    .filter((song) => song.songId && song.practiceMs > 0)
    .slice(0, MAX_REPORT_SONGS);

  return songs.length > 0 ? songs : undefined;
};

/**
 * The server day this report is being filed on — the bucket the daily Fame
 * counter belongs to. Always "now", even for a back-dated report: that report's
 * own day is long closed, and pointing the counter at it would hand the user a
 * fresh allowance for today.
 *
 * Read from the server clock rather than the client's `clientTodayISO`, because
 * the daily Fame allowance is an economy limit, not a personal habit. Taking it
 * from the browser meant the cap rolled over at a different instant for every
 * player — and that a client claiming to be in Kiritimati got a second day's
 * worth of Fame ten hours before anyone else. The streak still uses the client's
 * local day (see `reportUpdateUserStats`), which is why that field stays.
 */
const getReportDayKey = (): string => new Date().toISOString().slice(0, 10);

/**
 * Files one practice report for a player: points, Fame, streak, achievements,
 * per-skill time, the session log and the activity feed entry. Shared by the
 * report form's route (`/api/user/report`) and the MCP server, so a session
 * logged from either is scored the same way.
 *
 * `uid` must already be verified by the caller; `inputData` is treated as
 * client-controlled.
 */
export async function submitPracticeReport(
  uid: string,
  inputData: ReportFormikInterface,
) {
  const userData = await firebaseGetUserData(uid);
  const currentUserSongLists = await getUserSongListsAdmin(uid);

  const currentUserStats: StatisticsDataInterface = {
    lvl: 1,
    points: 0,
    sessionCount: 0,
    habitsCount: 0,
    dayWithoutBreak: 0,
    actualDayWithoutBreak: 0,
    maxPoints: 0,
    currentLevelMaxPoints: 100,
    lastReportDate: new Date().toISOString(),
    guitarStartDate: null,
    achievements: [],
    time: {
      technique: 0,
      theory: 0,
      hearing: 0,
      creativity: 0,
      longestSession: 0,
    },
    ...(userData?.statistics || {}),
    skills: userData?.skills || { unlockedSkills: {} },
  };

  let report;
  try {
    report = reportUpdateUserStats({
      currentUserStats,
      inputData,
      currentUserSongLists,
      // The gear half of the achievement context. Same stored arsenal the Fame
      // bonuses above are priced from, so a badge can never disagree with the
      // rate the session paid.
      arsenalSummary: summarizeArsenal(userData?.arsenal),
    });
  } catch (error) {
    console.error("reportUpdateUserStats failed:", error);
    throw new ReportProcessingError(
      error instanceof Error ? error.message : String(error),
    );
  }

  // Calculate points gained in this session - use the points from current report only
  const pointsGained = report.raitingData.totalPoints || 0;

  // Recomputed from the stored arsenal rather than read off the denormalized
  // `rigLevel` field: that field is only refreshed by arsenal writes, so a
  // stale one would pay the wrong rate. The arsenal is already in memory from
  // `firebaseGetUserData`, so this costs no extra read. Never trust the
  // request body for it — the payload is client-controlled.
  const rigLevel = userData?.arsenal
    ? getRigLevel(userData.arsenal)
    : typeof userData?.rigLevel === "number"
      ? userData.rigLevel
      : 0;

  // Traits read the shape of this one session — per-category minutes and the
  // skills it trained — which is why they are resolved here rather than inside
  // `calculateSessionFame`, which only ever sees a total. Same rule as the rig
  // level above: the arsenal comes from the stored document, never the body.
  // Same rule as the rig level: scored off the stored board, never off the
  // request body. The wiring bonus is worth real Fame, so a client must not be
  // able to claim a by-the-book chain it has not actually arranged.
  const chainRate = getChainFameRate(userData?.arsenal);

  const traitPayout = getRigTraitPayout(
    buildRigTraitContext(userData?.arsenal),
    {
      minutes: {
        technique: report.timeSummary.techniqueTime / 60000,
        theory: report.timeSummary.theoryTime / 60000,
        hearing: report.timeSummary.hearingTime / 60000,
        creativity: report.timeSummary.creativityTime / 60000,
      },
      skills: Object.entries(inputData.skillPointsGained ?? {})
        .filter(([, points]) => Number(points) > 0)
        .map(([skillId]) => skillId),
    },
  );

  // Fame no longer mirrors points: it pays out on a concave curve over the
  // user's daily practice total, so short daily sessions beat marathons and
  // the shop economy can't be inflated by one very long (self-reported) day.
  const fameResult = calculateSessionFame({
    sessionTimeMs: report.timeSummary.sumTime,
    dayKey: getReportDayKey(),
    streak: report.currentUserStats.actualDayWithoutBreak,
    fameDay: currentUserStats.fameDay,
    accuracy: inputData.micPerformance?.accuracy,
    isDateBackReport: report.isDateBackReport,
    rigLevel,
    traitFame: traitPayout.fame,
    traitRate: traitPayout.rate,
    chainRate,
  });
  const fameEarned = fameResult.fame;

  const seasonId = await ensureCurrentSeason();

  // `songId`/`songTitle`/`songArtist` stay the session's primary song so every
  // older consumer keeps working; `songs` carries the full per-song breakdown.
  const reportSongs = sanitizeReportSongs(inputData.songs);
  const songDetails =
    inputData.songId ||
    inputData.songTitle ||
    inputData.songArtist ||
    reportSongs
      ? {
          ...(inputData.songId && { songId: inputData.songId }),
          ...(inputData.songTitle && { songTitle: inputData.songTitle }),
          ...(inputData.songArtist && { songArtist: inputData.songArtist }),
          // Sanitized down to id, title, artist and time — what stored reports
          // have always held, narrower than the form's entries.
          ...(reportSongs && { songs: reportSongs as ReportSongEntry[] }),
        }
      : undefined;

  const writePromises: Promise<unknown>[] = [];

  // Keep `config/achievementStats` live, so the collection screen can show
  // how many players hold each badge without counting accounts per request.
  //
  // Its own write rather than part of `firebaseUpdateUserStats`: a lost count
  // must never cost a player their session. Increments rather than absolute
  // writes, so two players finishing at once cannot clobber each other.
  //
  // Drifts over time — a failed write here, a badge granted by hand — which
  // is what `npm run backfill-achievement-stats` exists to repair.
  // Crossing the line, not the first session ever: `countsAsPlayer` decides
  // where the line is, and comparing both sides of the report keeps this
  // correct if that threshold ever moves.
  const becameAPlayer =
    !countsAsPlayer(report.previousUserStats) &&
    countsAsPlayer(report.currentUserStats);

  const statsUpdate = buildAchievementStatsUpdate(
    report.newAchievements,
    becameAPlayer,
    // Wrapped rather than passed bare: a static handed off as a reference
    // loses its receiver, and this one is not ours to assume is bound.
    (by) => FieldValue.increment(by),
  );

  if (statsUpdate) {
    const [statsCollection, statsDoc] = ACHIEVEMENT_STATS_PATH.split("/");

    writePromises.push(
      firestore
        .collection(statsCollection)
        .doc(statsDoc)
        // `set(..., { merge: true })` so the very first report of a fresh
        // deployment creates the document instead of failing on a missing one.
        // It also means the payload must nest its counters rather than name
        // fields `counts.<id>` — `set` takes a dotted key literally, where
        // `update` would read it as a path. `buildAchievementStatsUpdate`
        // owns that shape and the test that pins it.
        .set(statsUpdate, { merge: true })
        .catch((error: unknown) => {
          // A lost count must never cost a player their session.
          console.error("achievement stats increment failed:", error);
        }),
    );
  }

  // The level ladder pays forwards only, so the first report an account files
  // fixes where its history ends: the level it stood on *before* this session.
  // Everything below that was climbed while the rewards did not exist and is
  // never paid out; everything this session earns is. Sealed here rather than
  // left to `/api/rewards/claim-levels` — that route runs after the stats are
  // in, so on its own it would seal the baseline at the level the session just
  // reached and swallow the very rung it was meant to pay.
  if (readRewardLedger(userData).levelBaseline === null) {
    writePromises.push(
      firestore
        .collection("users")
        .doc(uid)
        // `merge` so nothing else under `rewards` is touched — the ledger this
        // sits in is written by the reward routes, not by this one.
        .set(
          { rewards: { levelBaseline: report.previousUserStats.lvl } },
          { merge: true },
        )
        .catch((error: unknown) => {
          // A missed seal costs nothing a session: the claim route seals it
          // itself, one rung higher at worst.
          console.error("level baseline seed failed:", error);
        }),
    );
  }

  writePromises.push(
    firebaseUpdateUserStats(
      uid,
      report.currentUserStats,
      report.timeSummary,
      pointsGained,
      seasonId,
      fameEarned,
      fameResult.fameDay,
    ),
  );

  writePromises.push(
    firebaseSetUserExerciseRaprot(
      uid,
      report.raitingData,
      inputData.reportTitle,
      report.isDateBackReport,
      report.timeSummary,
      seasonId,
      inputData.planId ?? null,
      songDetails,
    ),
  );

  // "Last played" stamps for the Rotation panel. Back-dated logs are skipped:
  // they describe a day already gone and would make an item look fresher
  // than it is.
  const lastPracticedUpdate = report.isDateBackReport
    ? null
    : buildLastPracticedUpdate(
        {
          songId: inputData.songId,
          songs: reportSongs,
          practiced: inputData.practiced,
        },
        Date.now(),
      );

  if (lastPracticedUpdate) {
    writePromises.push(
      firestore
        .collection("users")
        .doc(uid)
        .collection("settings")
        .doc("rotation")
        .set(lastPracticedUpdate, { merge: true })
        .catch((error: unknown) => {
          // A missed stamp only makes an item look older than it is.
          console.error("rotation lastPracticed write failed:", error);
        }),
    );
  }

  // The course and lessons a course session covered. Kept out of the report
  // and the feed entry on purpose: other players read both, and a course's
  // name is the owner's to show (see lib/courses/courseSessions).
  const courseSession = sanitizeCourseSession(inputData.course);
  if (courseSession) {
    writePromises.push(
      saveCourseSession(
        uid,
        report.raitingData.reportDate.toISOString(),
        courseSession,
      ).catch((error: unknown) => {
        // Without it the practice log just shows the session as "Course".
        console.error("course session write failed:", error);
      }),
    );
  }

  if (!report.isDateBackReport) {
    // `streakDays` is the activity-log-derived streak the client sent — the same
    // number the header widget shows, already validated and persisted by
    // reportUpdateUserStats. The stored `actualDayWithoutBreak` counter behind
    // `bonusPoints.streak` drifts after a timezone slip, so it is only a fallback.
    const discordStreak =
      report.currentUserStats.streakDays ??
      report.raitingData.bonusPoints.streak;
    // Measured against the streak the last report stored, so only the day's
    // first session — the one that moved it — announces a milestone.
    const streakMilestone = getReachedFeedStreakMilestone(
      report.previousUserStats?.streakDays ??
        report.previousUserStats?.actualDayWithoutBreak ??
        0,
      discordStreak,
    );

    writePromises.push(
      firebaseAddLogReport(
        uid,
        report.currentUserStats.lastReportDate,
        report.raitingData.totalPoints,
        report.newAchievements,
        {
          isNewLevel: report.isNewLevel,
          level: report.currentUserStats.lvl,
        },
        report.timeSummary,
        // The log falls back to the stored avatar when none is sent.
        inputData.avatarUrl ?? undefined,
        inputData.planId ?? null,
        songDetails,
        discordStreak,
        inputData.skillPointsGained,
        report.newRecords,
        inputData.exerciseRecords,
        inputData.reportTitle,
        inputData.micPerformance,
        inputData.earTrainingPerformance,
        {
          exerciseIds: sanitizeLoggedExerciseIds(inputData.exerciseIds),
          lessonVideoId: sanitizeLessonVideoId(inputData.lessonVideoId),
        },
        sanitizeBossRun(inputData.bossRun),
        streakMilestone,
      ),
    );
  }

  // A scored session of someone else's community plan is a play of it, and the
  // summary then asks the player to rate the plan. Back-dated reports are left
  // out, as they are from the feed: the plan was not played today.
  const communityPlanPromise =
    !report.isDateBackReport && report.raitingData.totalPoints > 0
      ? recordPlanPlay(uid, inputData.planId).catch((error: unknown) => {
          // A missed play only leaves the plan one lower on the Community list.
          console.error("community plan play failed:", error);
          return null;
        })
      : Promise.resolve(null);

  await Promise.all(writePromises);
  const communityPlan = await communityPlanPromise;

  invalidateActivityLogsCache(uid);

  return {
    ...report,
    raitingData: {
      ...report.raitingData,
      fameEarned,
      fameStreakBonus: fameResult.streakBonus,
      fameAccuracyBonus: fameResult.accuracyBonusApplied,
      fameRigBonus: fameResult.rigFame,
      fameChainBonus: fameResult.chainFame,
      fameTraitBonus: fameResult.traitFame,
      ...(communityPlan && { communityPlan }),
    },
  };
}
