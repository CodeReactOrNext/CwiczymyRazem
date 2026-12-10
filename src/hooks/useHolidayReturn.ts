import { useIntlWordLocale } from "lib/i18n/dateLocale";
import { getLocalDayKey } from "utils/gameLogic/localDay";
import {
  dayKeyToLocalDate,
  getCurrentHoliday,
  getHolidayReturnDay,
  getStreakHolidays,
} from "utils/gameLogic/streakHolidays";

/**
 * The day a player is back ("Jan 4") while a holiday is under way, else null —
 * one still ahead is nobody else's business yet.
 */
export const useHolidayReturn = (
  statistics: { streakHolidays?: unknown } | null | undefined,
): string | null => {
  const locale = useIntlWordLocale();
  const todayKey = getLocalDayKey(new Date());
  const holiday = getCurrentHoliday(getStreakHolidays(statistics), todayKey);
  if (!holiday || holiday.from > todayKey) return null;
  return dayKeyToLocalDate(getHolidayReturnDay(holiday)).toLocaleDateString(
    locale,
    { month: "short", day: "numeric" },
  );
};
