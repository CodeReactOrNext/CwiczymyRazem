import {
  DEFAULT_REMINDER_HOUR_UTC,
  STREAK_REMINDER_LOCAL_HOUR,
} from "constants/streakReminder";
import type { ArsenalSummary } from "feature/arsenal/data/arsenalSummary";
import { EMPTY_ARSENAL_SUMMARY } from "feature/arsenal/data/arsenalSummary";
import type { ReportFormikInterface } from "feature/user/view/ReportView/ReportView.types";
import type { SongListInterface } from "src/pages/api/user/report";
import type { StatisticsDataInterface } from "types/api.types";
import { getDateFromPast, inputTimeConverter } from "utils/converter";

import {
  AchievementManager,
  checkIsPracticeToday,
  getPointsToLvlUp,
  getUpdatedActualDayWithoutBreak,
  levelUpUser,
  makeRatingData,
} from "./index";
import { getReminderHourUtc, isValidTimeZone } from "./localDay";
import { getStreakHolidays } from "./streakHolidays";

/**
 * Adds a report's per-skill time to the stored totals. The payload comes from
 * the client, so each entry is kept only if it is a sane skill id and a
 * positive duration, and is capped at the session's own length — under the
 * whole-time-per-skill rule no single skill can get more than that.
 */
export const addSkillTime = (
  stored: Record<string, number> | undefined,
  gained: Record<string, number> | undefined,
  sessionMs: number
): Record<string, number> => {
  const totals = { ...(stored ?? {}) };
  Object.entries(gained ?? {}).forEach(([skillId, ms]) => {
    if (!/^[a-z_-]{1,40}$/.test(skillId)) return;
    const value = Math.min(Number(ms), sessionMs);
    if (!Number.isFinite(value) || value <= 0) return;
    totals[skillId] = (totals[skillId] ?? 0) + Math.round(value);
  });
  return totals;
};

interface updateUserStatsProps {
  currentUserStats: StatisticsDataInterface;
  inputData: ReportFormikInterface;
  currentUserSongLists: SongListInterface;
  /**
   * Flat gear facts the gear achievements read. Absent means "no arsenal to
   * speak of" rather than an error, so a caller that predates the Arsenal
   * simply earns none of them.
   */
  arsenalSummary?: ArsenalSummary;
}
export const reportUpdateUserStats = ({
  currentUserStats,
  inputData,
  currentUserSongLists,
  arsenalSummary = EMPTY_ARSENAL_SUMMARY
}: updateUserStatsProps) => {
  // Parse client's local date as UTC midnight to avoid timezone drift.
  // New format: "YYYY-MM-DD" (local date string from client).
  // Old format: full ISO timestamp (backward compat — normalize to UTC midnight).
  const parseClientDate = (iso: string): Date => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return new Date(iso + "T00:00:00Z");
    }
    const d = new Date(iso);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  const clientToday = inputData.clientTodayISO ? parseClientDate(inputData.clientTodayISO) : new Date();
  // Real client instant (with time-of-day) — used as the base for the stored
  // reportDate so its calendar day stays correct in every timezone (charts/summary
  // render in the viewer's local time). Falls back to the server clock if absent.
  const clientNow =
    inputData.clientNowISO && !isNaN(new Date(inputData.clientNowISO).getTime())
      ? new Date(inputData.clientNowISO)
      : new Date();
  const {
    time = { technique: 0, theory: 0, hearing: 0, creativity: 0, longestSession: 0 },
    habitsCount = 0,
    maxPoints = 0,
    sessionCount = 0,
    points = 0,
    lvl = 1,
    lastReportDate = clientToday.toISOString(),
    actualDayWithoutBreak = 0,
    dayWithoutBreak = 0,
    achievements = [],
  } = currentUserStats || {};
  const isDateBackReport = inputData.countBackDays;
  const timeSummary = inputTimeConverter(inputData);
  const userLastReportDate = new Date(lastReportDate!);
  const {
    techniqueTime = 0,
    theoryTime = 0,
    hearingTime = 0,
    creativityTime = 0,
    sumTime = 0
  } = timeSummary || {};
  const didPracticeToday = isDateBackReport
    ? false
    : checkIsPracticeToday(userLastReportDate, clientToday);

  const updatedActualDayWithoutBreak = getUpdatedActualDayWithoutBreak(
    actualDayWithoutBreak,
    userLastReportDate,
    didPracticeToday,
    clientToday,
    getStreakHolidays(currentUserStats)
  );

  // Handle back-dated reports: update streak and lastReportDate when appropriate
  let backDateStreak = actualDayWithoutBreak;
  let backDateLastReport = lastReportDate!;

  if (isDateBackReport) {
    const reportDate = getDateFromPast(isDateBackReport, clientToday);
    const lastReport = new Date(lastReportDate!);

    // Calculate the day just before the current streak started
    const streakStart = new Date(lastReport);
    streakStart.setDate(streakStart.getDate() - (actualDayWithoutBreak - 1));
    const dayBeforeStreak = new Date(streakStart);
    dayBeforeStreak.setDate(dayBeforeStreak.getDate() - 1);

    const isSameDay = (d1: Date, d2: Date) =>
      d1.getUTCDate() === d2.getUTCDate() &&
      d1.getUTCMonth() === d2.getUTCMonth() &&
      d1.getUTCFullYear() === d2.getUTCFullYear();

    const dayAfterLastReport = new Date(lastReport);
    dayAfterLastReport.setDate(dayAfterLastReport.getDate() + 1);

    if (isSameDay(reportDate, dayBeforeStreak) || isSameDay(reportDate, dayAfterLastReport)) {
      backDateStreak = actualDayWithoutBreak + 1;
    }

    // Update lastReportDate if the back-dated report is more recent
    if (reportDate.getTime() > lastReport.getTime()) {
      backDateLastReport = reportDate.toISOString();
    }
  }

  const finalStreak = isDateBackReport ? backDateStreak : updatedActualDayWithoutBreak;

  const finalLastReportDate = isDateBackReport
    ? backDateLastReport
    : clientToday.toISOString();

  // `lastReportDate` is UTC-midnight of the reporter's *local* day, so its date
  // part already IS that local day — no offset maths, nothing to re-interpret.
  const lastPracticeLocalDay = finalLastReportDate.slice(0, 10);

  // The stored counter can be pinned to the wrong calendar day by a single past
  // timezone slip and never recovers; the client sends the streak it derived
  // from the local-time activity log, which self-heals and is exactly what the
  // UI renders (see getReconciledStreak). Persisting it lets the reminder cron
  // and the Discord feed quote the app's number without loading any logs.
  // Back-dated reports are excluded: the client's log predates the entry being
  // filed, so its walk would miss the very day this report adds.
  const clientStreak = inputData.clientDisplayStreak;
  const streakDays =
    !isDateBackReport &&
    typeof clientStreak === "number" &&
    Number.isInteger(clientStreak) &&
    clientStreak >= 0
      ? clientStreak
      : finalStreak;

  // The streak the player is actually shown. `finalStreak` is the counter, which
  // a past timezone slip can pin below the truth for good; `streakDays` is the
  // local-time activity log walked on the client. Everything that grades a
  // streak — the record, the badges — reads this, so a badge is never withheld
  // from a run the app itself has been displaying for weeks.
  const effectiveStreak = Math.max(finalStreak, streakDays);

  // The all-time record. Also healed from the log, because the best run can sit
  // far behind the current one — a player whose longest streak was cut in half
  // by a timezone slip would otherwise be shown "ready" for the 100-day badge on
  // the panel and never be granted it here. A record only ever climbs, so taking
  // the highest of the three can neither lose a real record nor revoke a badge.
  const longestStreak = inputData.clientLongestStreak;
  const recordStreak = Math.max(
    dayWithoutBreak,
    effectiveStreak,
    typeof longestStreak === "number" &&
      Number.isInteger(longestStreak) &&
      longestStreak >= 0
      ? longestStreak
      : 0
  );

  const timeZone = isValidTimeZone(inputData.clientTimeZone)
    ? inputData.clientTimeZone
    : null;

  const raiting = {
    ...(isDateBackReport
      ? makeRatingData(inputData, sumTime, 1, clientNow)
      : makeRatingData(inputData, sumTime, updatedActualDayWithoutBreak, clientNow)),
  };
  const updatedLevel = levelUpUser(lvl, points + raiting.totalPoints);
  const isNewLevel = updatedLevel > lvl;

  const updatedUserData: StatisticsDataInterface = {
    ...currentUserStats,
    time: {
      technique: time.technique + techniqueTime,
      theory: time.theory + theoryTime,
      hearing: time.hearing + hearingTime,
      creativity: time.creativity + creativityTime,
      longestSession: time.longestSession < sumTime ? sumTime : time.longestSession,
    },
    skills: {
      ...currentUserStats.skills,
      unlockedSkills: {
        ...(currentUserStats.skills?.unlockedSkills || {}),
        ...(inputData.skillPointsGained ? Object.entries(inputData.skillPointsGained).reduce((acc, [skillId, pointsGained]) => {
          const currentPoints = (currentUserStats.skills?.unlockedSkills?.[skillId] || 0);
          acc[skillId] = currentPoints + pointsGained;
          return acc;
        }, {} as Record<string, number>) : {})
      },
      timeSpent: addSkillTime(
        currentUserStats.skills?.timeSpent,
        inputData.skillTimeGained,
        sumTime
      ),
    },
    points: points + raiting.totalPoints,
    lvl: updatedLevel,
    currentLevelMaxPoints: getPointsToLvlUp(updatedLevel + 1),
    sessionCount: didPracticeToday ? sessionCount : sessionCount + 1,
    habitsCount: habitsCount + raiting.bonusPoints.habitsCount,
    dayWithoutBreak: recordStreak,
    maxPoints: maxPoints < raiting.totalPoints ? raiting.totalPoints : maxPoints,
    actualDayWithoutBreak: finalStreak,
    achievements: achievements,
    lastReportDate: finalLastReportDate,
    streakDays,
    lastPracticeLocalDay,
    // Absent zone leaves whatever was stored before untouched (spread above) —
    // one browser that won't resolve `Intl` must not un-schedule the user.
    //
    // It must still leave the account *scheduled*, though. The cron reaches
    // users through `reminderHourUtc` alone, so an account that never receives
    // one would never be considered at all; it used to be caught by a daily
    // scan of the whole users collection, which cost more than every other
    // automated read in the project combined. Falling back to the default
    // bucket here is what let that scan go — and only where nothing is stored
    // yet, so a user already placed in a zone keeps their own evening.
    ...(timeZone
      ? {
          timeZone,
          reminderHourUtc: getReminderHourUtc(
            timeZone,
            STREAK_REMINDER_LOCAL_HOUR,
            clientNow
          ),
        }
      : currentUserStats.reminderHourUtc === undefined && {
          reminderHourUtc: DEFAULT_REMINDER_HOUR_UTC,
        }),
    guitarStartDate: null
  };

  const newAchievements = AchievementManager.getNewlyEarned({
    statistics: {
      ...updatedUserData,
      // Graded against the streak the player is shown, not the raw counter —
      // otherwise a 100-day run reads as "41/100" on the panel and the badge
      // never lands, because the counter it is measured against is stuck.
      actualDayWithoutBreak: effectiveStreak,
    },
    sessionResults: raiting,
    inputData,
    songLists: currentUserSongLists,
    arsenal: arsenalSummary
  });
  const updatedUserDataWithAchievements: StatisticsDataInterface = {
    ...updatedUserData,
    achievements: [...newAchievements, ...updatedUserData.achievements],
  };
  const dateToReport = isDateBackReport
    ? getDateFromPast(isDateBackReport, clientNow)
    : clientNow;

  const newRecords = {
    maxPoints: raiting.totalPoints > maxPoints,
    longestSession: sumTime > time.longestSession,
    maxStreak: effectiveStreak > dayWithoutBreak,
    newLevel: isNewLevel,
  };

  return {
    currentUserStats: updatedUserDataWithAchievements,
    previousUserStats: currentUserStats,
    raitingData: raiting,
    reportDate: dateToReport,
    isDateBackReport,
    timeSummary,
    newAchievements,
    isNewLevel,
    newRecords,
  };
};
