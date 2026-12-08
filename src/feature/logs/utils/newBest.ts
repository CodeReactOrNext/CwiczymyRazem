import type {
  FirebaseLogsInterface,
  LoggedScoreRecord,
} from "feature/logs/types/logs.type";

const isBeaten = (
  record: LoggedScoreRecord | undefined,
  performance: { score: number } | undefined,
): boolean =>
  !!record &&
  !!performance &&
  record.score === performance.score &&
  (record.previousScore ?? 0) > 0;

/**
 * Whether the score a session shows is the player's new best. A session keeps the records of its
 * earlier runs, so the record has to be this very score; and a first run of an exercise beats
 * nothing, so it isn't one. Logs from before `previousScore` can't tell and say nothing.
 */
export const isNewBest = ({
  exerciseRecords,
  micPerformance,
  earTrainingPerformance,
}: Pick<
  FirebaseLogsInterface,
  "exerciseRecords" | "micPerformance" | "earTrainingPerformance"
>): boolean =>
  isBeaten(exerciseRecords?.micHighScore, micPerformance) ||
  isBeaten(exerciseRecords?.clickHighScore, micPerformance) ||
  isBeaten(exerciseRecords?.earTrainingHighScore, earTrainingPerformance);
