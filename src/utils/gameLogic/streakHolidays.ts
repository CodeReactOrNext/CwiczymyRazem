import { daysBetweenDayKeys, getLocalDayKey } from "./localDay";

/**
 * Holiday: days the player marked ahead of time as away without a guitar.
 * Like the rest day, a holiday day bridges the streak without adding to it —
 * the number still counts days actually played — but there is no weekly limit
 * inside the range.
 *
 * Holidays are kept as a list, never overwritten: the streak is walked from the
 * whole log every time, so dropping a past holiday would break a streak it
 * already carried. Only a holiday that has not started can be removed, and one
 * under way can only be cut short to yesterday.
 *
 * Days are local `YYYY-MM-DD` keys, the same calendar the streak walk uses.
 */
export interface StreakHoliday {
  /** First day away, inclusive. */
  from: string;
  /** Last day away, inclusive. */
  to: string;
}

/** Longest single holiday. */
export const HOLIDAY_MAX_DAYS = 14;
/** All holiday days that fall in one calendar year. */
export const HOLIDAY_DAYS_PER_YEAR = 28;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const isHoliday = (value: unknown): value is StreakHoliday =>
  !!value &&
  typeof value === "object" &&
  typeof (value as StreakHoliday).from === "string" &&
  typeof (value as StreakHoliday).to === "string" &&
  DAY_KEY.test((value as StreakHoliday).from) &&
  DAY_KEY.test((value as StreakHoliday).to) &&
  (value as StreakHoliday).from <= (value as StreakHoliday).to;

/** The player's holidays, oldest first; anything malformed is dropped. */
export const getStreakHolidays = (
  statistics: { streakHolidays?: unknown } | null | undefined,
): StreakHoliday[] => {
  const raw = statistics?.streakHolidays;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isHoliday)
    .map(({ from, to }) => ({ from, to }))
    .sort((a, b) => a.from.localeCompare(b.from));
};

/** Day keys compare as strings, so a range check needs no date maths. */
export const isHolidayDay = (
  dayKey: string,
  holidays: readonly StreakHoliday[] | undefined,
): boolean =>
  !!holidays?.some((holiday) => holiday.from <= dayKey && dayKey <= holiday.to);

/** Same as `isHolidayDay`, for a Date in the host's local calendar. */
export const isHolidayDate = (
  date: Date,
  holidays: readonly StreakHoliday[] | undefined,
): boolean =>
  !!holidays?.length && isHolidayDay(getLocalDayKey(date), holidays);

export const getHolidayLength = ({ from, to }: StreakHoliday): number =>
  (daysBetweenDayKeys(from, to) ?? 0) + 1;

/** The holiday under way today, else the next one; null when none is ahead. */
export const getCurrentHoliday = (
  holidays: readonly StreakHoliday[],
  todayKey: string,
): StreakHoliday | null =>
  holidays.find((holiday) => holiday.to >= todayKey) ?? null;

/** A day key as local midnight, for calendars and date labels. */
export const dayKeyToLocalDate = (dayKey: string): Date => {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const shiftDayKey = (dayKey: string, amount: number): string => {
  const [y, m, d] = dayKey.split("-").map(Number);
  return getLocalDayKey(new Date(y, m - 1, d + amount));
};

/** Holiday days that fall inside `year`, across all holidays. */
export const getHolidayDaysInYear = (
  holidays: readonly StreakHoliday[],
  year: number,
): number => {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  return holidays.reduce((sum, holiday) => {
    const from = holiday.from > first ? holiday.from : first;
    const to = holiday.to < last ? holiday.to : last;
    return from > to ? sum : sum + getHolidayLength({ from, to });
  }, 0);
};

export type HolidayError =
  | "past"
  | "order"
  | "too_long"
  | "overlap"
  | "year_cap";

/** Why a new holiday cannot be saved, or null when it can. */
export const validateHoliday = (
  holidays: readonly StreakHoliday[],
  holiday: StreakHoliday,
  todayKey: string,
): HolidayError | null => {
  if (!isHoliday(holiday)) return "order";
  // Planned ahead only: a holiday cannot reach back and mend a broken streak.
  if (holiday.from < todayKey) return "past";
  if (getHolidayLength(holiday) > HOLIDAY_MAX_DAYS) return "too_long";
  if (
    holidays.some(
      (other) => other.from <= holiday.to && holiday.from <= other.to,
    )
  ) {
    return "overlap";
  }
  const years = new Set([
    Number(holiday.from.slice(0, 4)),
    Number(holiday.to.slice(0, 4)),
  ]);
  for (const year of years) {
    if (
      getHolidayDaysInYear([...holidays, holiday], year) > HOLIDAY_DAYS_PER_YEAR
    ) {
      return "year_cap";
    }
  }
  return null;
};

export const addHoliday = (
  holidays: readonly StreakHoliday[],
  holiday: StreakHoliday,
): StreakHoliday[] =>
  [...holidays, { from: holiday.from, to: holiday.to }].sort((a, b) =>
    a.from.localeCompare(b.from),
  );

/**
 * Cancels the current holiday: one that has not started goes away, one under
 * way ends yesterday, so the days it already carried keep carrying the streak.
 */
export const cancelHoliday = (
  holidays: readonly StreakHoliday[],
  todayKey: string,
): StreakHoliday[] => {
  const current = getCurrentHoliday(holidays, todayKey);
  if (!current) return [...holidays];
  const yesterday = shiftDayKey(todayKey, -1);
  return holidays.flatMap((holiday) => {
    if (holiday !== current) return [holiday];
    if (holiday.from > yesterday) return [];
    return [{ from: holiday.from, to: yesterday }];
  });
};

/** The day after a holiday ends — "back on". */
export const getHolidayReturnDay = (holiday: StreakHoliday): string =>
  shiftDayKey(holiday.to, 1);
