/**
 * An exercise leaderboard lists its top 100 and no further: the board is for
 * chasing the best, and reading deep into it would cost a document read per row.
 */
export const EXERCISE_LEADERBOARD_SIZE = 100;

/** Rows read per "Show more" — most players only look at the top. */
export const EXERCISE_LEADERBOARD_PAGE_SIZE = 25;

/** "#7" inside the board, "100+" for a place the board does not list. */
export const formatExercisePlace = (rank: number): string =>
  rank > EXERCISE_LEADERBOARD_SIZE ? `${EXERCISE_LEADERBOARD_SIZE}+` : `#${rank}`;
