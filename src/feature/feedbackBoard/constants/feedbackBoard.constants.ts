export const FEEDBACK_TITLE_MAX = 120;
export const FEEDBACK_BODY_MAX = 5000;
export const FEEDBACK_COMMENT_MAX = 3000;
export const FEEDBACK_CLIENT_MAX = 80;

/** Per player per UTC day: enough for a bad day with the app, not enough to flood it. */
export const FEEDBACK_THREADS_PER_DAY = 5;
export const FEEDBACK_COMMENTS_PER_DAY = 40;

/**
 * Support tokens a thread's author is paid when it is closed as completed —
 * by the owner on the site, or with a Done tag on Discord. Once per thread, and
 * never for closing your own thread.
 */
export const FEEDBACK_DONE_REWARD_TOKENS = 2;

/**
 * Only threads opened from here on earn it. The reward pays forwards: threads
 * already on the board when it shipped — closed, or open and closed later —
 * were filed without it and are not paid back (owner's call, 2026-12-08).
 */
export const FEEDBACK_DONE_REWARD_SINCE = Date.parse("2026-12-08T12:00:00Z");
