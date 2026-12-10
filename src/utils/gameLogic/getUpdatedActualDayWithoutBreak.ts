import { isHolidayDay, type StreakHoliday } from "./streakHolidays";

/** A UTC-midnight date's day key; these dates already carry the local day. */
const utcDayKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Whether every day between the last report and today was a holiday, so the
 * counter (and the points bonus it pays) goes on from where it stopped.
 */
const wasAwayUntil = (
  lastReport: Date,
  today: Date,
  holidays: readonly StreakHoliday[]
): boolean => {
  if (isNaN(lastReport.getTime())) return false;
  const lastKey = utcDayKey(lastReport);
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() - 1);
  while (utcDayKey(day) > lastKey) {
    if (!isHolidayDay(utcDayKey(day), holidays)) return false;
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return utcDayKey(day) === lastKey;
};

export const getUpdatedActualDayWithoutBreak = (
  actualDayWithoutBreak: number,
  userLastReportDate: Date,
  didPracticeToday: boolean,
  baseDate?: Date,
  holidays: readonly StreakHoliday[] = []
) => {
  if (didPracticeToday) {
    return actualDayWithoutBreak;
  }

  const today = baseDate || new Date();
  const yesterday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1));

  const isYesterday =
    userLastReportDate.getUTCDate() === yesterday.getUTCDate() &&
    userLastReportDate.getUTCMonth() === yesterday.getUTCMonth() &&
    userLastReportDate.getUTCFullYear() === yesterday.getUTCFullYear();

  if (isYesterday || wasAwayUntil(userLastReportDate, today, holidays)) {
    return actualDayWithoutBreak + 1;
  }

  return 1;
};
