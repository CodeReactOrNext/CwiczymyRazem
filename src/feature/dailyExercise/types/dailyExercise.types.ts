import type { PartId, PartTier } from "feature/arsenal/types/arsenal.types";
import type { TimingCounts } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";

/** One player's best run on one day's board. */
export interface DailyExerciseEntry {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  score: number;
  accuracy: number;
  bpm?: number;
  /** ms since epoch of the run that set this score. */
  updatedAt: number;
  /** The run was kept note by note too, so the board can open it. Absent on
   *  runs from before 2026-12-10 and where nothing was heard note by note. */
  hasRun?: boolean;
}

/**
 * How a run on the board was played, as it is sent and stored. Kept in a
 * document of its own beside the entry (dailyExerciseLeaderboards/{day}/runs/
 * {uid}), so that loading the board doesn't load every run on it.
 */
export interface DailyRun {
  /** The longest run of notes hit in a row. */
  streak: number;
  /** Timed notes that landed on time, 0–100; null where timing isn't judged. */
  onTimePct: number | null;
  /** Hits per timing grade. */
  timing: TimingCounts | null;
  /** Every note of the run, as encodeRunNotes writes them. */
  notes: string;
}

/** A saved run, with what its entry says about it. */
export interface DailyRunDetail extends DailyRun {
  score: number;
  accuracy: number;
  bpm?: number;
  updatedAt: number;
}

/** One place of a closed board, as the results notification shows it. */
export interface DailyBoardPlace {
  place: number;
  displayName: string;
  score: number;
}

export interface DailyExerciseLeaderboard {
  dayKey: string;
  exerciseId: string | null;
  top: DailyExerciseEntry[];
  /** The asking player's own entry, whether or not it made the top five. */
  me: (DailyExerciseEntry & { rank: number }) | null;
  /** Everyone who has scored today. */
  players: number;
  /** What this day's #1 wins — fixed for the day, shown before anyone plays. */
  prize: DailyExercisePrize;
}

/** What a day's #1 wins: one rare mod or one Legendary part, fixed for the day. */
export type DailyExercisePrize =
  | {
      kind: "mod";
      /** Which pool it fits — a pedal mod never goes on a guitar. */
      modKind: "guitar" | "effect";
      featureId: string;
      label: string;
      points: number;
      /** The stat it raises, as the Arsenal names it ("Play Feeling", "Tone"…). */
      statLabel: string;
    }
  | {
      kind: "part";
      partId: PartId;
      label: string;
      tier: PartTier;
    };

export interface DailyExerciseSubmission {
  dayKey: string;
  exerciseId: string;
  score: number;
  accuracy: number;
  bpm?: number;
  run?: DailyRun;
}
