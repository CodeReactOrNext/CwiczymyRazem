import type { Exercise } from "../types/exercise.types";
import { isClickAnsweredMode } from "./huntModes";

const CONFIGURABLE_EXERCISE_IDS = new Set([
  "scale_practice_configurable",
  "chord_practice_configurable",
]);

/**
 * Configurable scale/chord practice has no leaderboard. Every pick in the setup
 * dialog generates its own exercise (own id, own tab), so scores would scatter
 * across one board per scale/chord combination while the entry exercise's board
 * stays empty forever — players only ever saw "No scores yet". Covers both the
 * entry exercise and anything the generators produced from it.
 */
export const hasLeaderboard = (
  exercise: Pick<Exercise, "id" | "_generatorConfig">
): boolean =>
  !CONFIGURABLE_EXERCISE_IDS.has(exercise.id) && !exercise._generatorConfig;

/**
 * Whether there is a board worth opening for the exercise: it keeps one (see
 * `hasLeaderboard`) and it is played in a way that gets scored — a tempo, a
 * tab or Guitar Pro file the mic follows, an ear riddle or a click-answered hunt.
 * One rule for every door to the board: session, skill panel, exercise preview.
 */
export const showsLeaderboard = (
  exercise: Pick<Exercise, "id" | "_generatorConfig"> &
    Partial<Pick<Exercise, "metronomeSpeed" | "riddleConfig" | "noteHuntConfig" | "tablature" | "gpFileUrl">>
): boolean =>
  hasLeaderboard(exercise) &&
  (!!exercise.metronomeSpeed ||
    !!exercise.riddleConfig ||
    !!exercise.gpFileUrl ||
    (!!exercise.noteHuntConfig?.mode && isClickAnsweredMode(exercise.noteHuntConfig.mode)) ||
    (!!exercise.tablature && exercise.tablature.length > 0));
