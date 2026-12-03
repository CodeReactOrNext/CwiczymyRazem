/** Streak lengths worth a headline of their own: the celebration screen, the practice log's calendar flag. */
export const STREAK_MILESTONES = [7, 30, 100, 365];

/** The early streaks the Activity feed announces, before it settles into every 50 days. */
const FEED_EARLY_STREAK_MILESTONES = [7, 14, 30];

/**
 * Streak lengths the Activity feed announces: 7, 14 and 30 days, then every 50 (50, 100, 150…),
 * and every full year (365, 730…). Often enough that a daily player shows up a few times a year,
 * rarely enough that the feed doesn't turn into a streak counter.
 */
export const isFeedStreakMilestone = (days: number): boolean =>
  Number.isInteger(days) &&
  days > 0 &&
  (FEED_EARLY_STREAK_MILESTONES.includes(days) ||
    days % 50 === 0 ||
    days % 365 === 0);

/**
 * The milestone a session's streak just reached, if it reached one. Only the session that moved
 * the streak onto the milestone counts — a second session the same day carries the same streak and
 * must not announce it again.
 */
export const getReachedFeedStreakMilestone = (
  previousStreak: number,
  streak: number,
): number | null =>
  streak > previousStreak && isFeedStreakMilestone(streak) ? streak : null;
