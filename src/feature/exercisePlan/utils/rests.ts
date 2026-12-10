import type { Exercise, RestSetting } from "../types/exercise.types";

export const PLAY_SECONDS = [30, 60, 120];
export const REST_SECONDS = [10, 30, 60];
export const DEFAULT_RESTS: RestSetting = { playSeconds: 60, restSeconds: 30 };

/** A round shorter than this at the end is played on into the one before it. */
const LAST_ROUND_MIN_SECONDS = 5;

/**
 * Whether the exercise can be played in rounds. Left out: what runs to its own
 * clock (a video, the metronome test), what never stops to play anything (a
 * song's section map), and the drills that are rounds already.
 */
export const supportsRests = (exercise: Exercise): boolean =>
  exercise.timeInMinutes > 0 &&
  !exercise.isPlayalong &&
  !exercise.videoUrl &&
  !exercise.earQuizConfig &&
  !exercise.noteHuntConfig &&
  !exercise.customGoal &&
  exercise.riddleConfig?.mode !== "sequenceRepeat" &&
  exercise.songData?.mode !== "sections" &&
  exercise.id !== "metronome_gap_test";

/** The exercise's clock at the end of round `roundsDone + 1`, in seconds; null when that one is the last. */
export const nextRestAt = (roundsDone: number, playSeconds: number, durationSeconds: number): number | null => {
  const at = (roundsDone + 1) * playSeconds;
  return at <= durationSeconds - LAST_ROUND_MIN_SECONDS ? at : null;
};

/** How many rounds an exercise of that length comes to. */
export const countRounds = (playSeconds: number, durationSeconds: number): number => {
  if (!(playSeconds > 0)) return 1;
  return Math.max(0, Math.floor((durationSeconds - LAST_ROUND_MIN_SECONDS) / playSeconds)) + 1;
};

/**
 * How many rounds are behind the player when playback starts. A rest begins on
 * the bar line before its round's end, so the clock a round resumes at may read
 * a little under it; further off than that, the clock was moved (a restart,
 * another exercise) and is read anew.
 */
export const syncRoundsDone = (roundsDone: number, playSeconds: number, elapsedSeconds: number): number => {
  const tooEarly = elapsedSeconds < (roundsDone - 0.5) * playSeconds;
  const tooLate = elapsedSeconds >= (roundsDone + 1) * playSeconds;
  return tooEarly || tooLate ? Math.max(0, Math.floor(elapsedSeconds / playSeconds)) : roundsDone;
};

/** 90 → "1:30". */
export const formatClock = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
