import type { RunLean } from "./runLean";
import { getRunLean } from "./runLean";
import type { RunNote, TimingCounts } from "./timingGrade";
import type { TimingPrecision } from "./timingPrecision";

/**
 * What a plan keeps of an exercise's run once its clock ran down: the two
 * numbers and the timing chart shown over its tab, its row in the table at the
 * plan's halfway mark, and its page in the session summary.
 */
export interface PlanRun {
  /** Notes hit, 0–100. */
  accuracy: number;
  /** The longest run of notes hit in a row. */
  streak: number;
  score: number;
  /** Hits per timing grade, for the summary's timing table. */
  timing: TimingCounts | null;
  /** Where the run leaned against the beat, for the same table. */
  precision: TimingPrecision | null;
  /** Timed notes that landed on time, 0–100. */
  onTimePct: number;
  /** How many notes the timing figures come from. */
  timedNotes: number;
  /** The run note by note, for the timing chart. */
  notes: readonly RunNote[];
  lean: RunLean | null;
}

interface RunSnapshot {
  accuracy: number;
  maxCombo: number;
  score?: number;
  timing?: TimingCounts | null;
  timingPrecision?: TimingPrecision | null;
  onTimePct?: number | null;
  noteLog?: readonly RunNote[] | null;
}

/** An exercise of the session as its summary lists it: played, and timed where the mic heard it. */
export interface SessionRun {
  exerciseId: string;
  title: string;
  /** null: played on the clock alone, or nothing timed was heard. */
  run: PlanRun | null;
}

/**
 * The run as the plan keeps it — null where there is no timing to show: no
 * mic, nothing heard, a hunt or strumming (they aren't timed note by note), or
 * too few timed notes to speak for the run (onTimePct is null then).
 */
export const toPlanRun = (snap: RunSnapshot | null | undefined): PlanRun | null => {
  if (!snap || snap.maxCombo === 0 || snap.onTimePct == null || !snap.noteLog) return null;
  const timedNotes = snap.noteLog.filter((note) => note.timingMs !== null).length;
  if (timedNotes < 2) return null;
  return {
    accuracy: Math.round(snap.accuracy),
    streak: snap.maxCombo,
    score: snap.score ?? 0,
    timing: snap.timing ?? null,
    precision: snap.timingPrecision ?? null,
    onTimePct: snap.onTimePct,
    timedNotes,
    notes: snap.noteLog,
    lean: getRunLean(snap.noteLog),
  };
};

export type OnTimeTone = "good" | "close" | "off";

/** The on-time figure in the colour of the chart's dots: most of them green, amber, orange. */
export const onTimeTone = (pct: number): OnTimeTone => (pct >= 85 ? "good" : pct >= 60 ? "close" : "off");
