import type { PlanRun } from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import { toPlanRun } from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import type { RunNote, TimingCounts } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";
import { MAX_TIMED_NOTES } from "feature/exercisePlan/views/PracticeSession/utils/timingPrecision";

import type { DailyRun, DailyRunDetail } from "../types/dailyExercise.types";

/** What a run's snapshot holds that the board keeps of it. */
interface RunSnapshot {
  maxCombo?: number;
  onTimePct?: number | null;
  timing?: TimingCounts | null;
  noteLog?: readonly RunNote[] | null;
}

/** One note as it is written: "bar", "bar,ms", "bar,x" for a miss, "bar,ms,cents". */
const NOTE = /^(\d{0,4})(?:,(x|-?\d{1,4})?(?:,(-?\d{1,4}))?)?$/;
const MISS = "x";

/** Longer than MAX_TIMED_NOTES notes can ever be written. */
const MAX_ENCODED_LENGTH = MAX_TIMED_NOTES * 18;

const roundTo4Digits = (value: number): number =>
  Math.max(-9999, Math.min(9999, Math.round(value)));

/**
 * The run's notes as one short string, a few characters a note. As a list of
 * objects a run of a few hundred notes would be tens of kilobytes, and
 * Firestore would index every number in it.
 */
export const encodeRunNotes = (notes: readonly RunNote[]): string =>
  notes
    .slice(0, MAX_TIMED_NOTES)
    .map(({ hit, timingMs, cents, measure }) =>
      [
        measure ?? "",
        !hit ? MISS : timingMs === null ? "" : roundTo4Digits(timingMs),
        cents === null ? "" : roundTo4Digits(cents),
      ]
        .join(",")
        .replace(/,+$/, ""),
    )
    .join(";");

/** The notes encodeRunNotes wrote; null when the string is not one of its. */
export const decodeRunNotes = (encoded: string): RunNote[] | null => {
  if (encoded === "") return [];
  if (encoded.length > MAX_ENCODED_LENGTH) return null;
  const written = encoded.split(";");
  if (written.length > MAX_TIMED_NOTES) return null;

  const notes: RunNote[] = [];
  for (const note of written) {
    const match = NOTE.exec(note);
    if (!match) return null;
    const [, measure, timing, cents] = match;
    notes.push({
      hit: timing !== MISS,
      timingMs: timing && timing !== MISS ? Number(timing) : null,
      cents: cents ? Number(cents) : null,
      ...(measure && { measure: Number(measure) }),
    });
  }
  return notes;
};

/** What the board keeps of a run just played; null where nothing was heard note by note. */
export const packDailyRun = (snap: RunSnapshot): DailyRun | null =>
  snap.maxCombo && snap.noteLog
    ? {
        streak: snap.maxCombo,
        onTimePct: snap.onTimePct ?? null,
        timing: snap.timing ?? null,
        notes: encodeRunNotes(snap.noteLog),
      }
    : null;

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_TIMED_NOTES
    ? Math.round(value)
    : null;

const parseTiming = (value: unknown): TimingCounts | null => {
  if (!value || typeof value !== "object") return null;
  const counts = value as Record<string, unknown>;
  const [loose, close, onTime] = [count(counts[1]), count(counts[2]), count(counts[3])];
  return loose === null || close === null || onTime === null ? null : { 1: loose, 2: close, 3: onTime };
};

/** A run as a client sent it, cleaned for storage — null if it is not one. */
export const parseDailyRun = (value: unknown): DailyRun | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const streak = count(raw.streak);
  const notes = typeof raw.notes === "string" ? decodeRunNotes(raw.notes) : null;
  if (streak === null || !notes) return null;
  const onTimePct = count(raw.onTimePct);
  return {
    streak,
    onTimePct: onTimePct === null ? null : Math.min(100, onTimePct),
    timing: parseTiming(raw.timing),
    notes: encodeRunNotes(notes),
  };
};

/** A saved run as the summary's own components take it. */
export interface OpenedDailyRun {
  notes: RunNote[];
  /** null where the run's timing isn't judged (bends) or too little of it was heard. */
  timed: PlanRun | null;
}

export const openDailyRun = (run: DailyRunDetail): OpenedDailyRun => {
  const notes = decodeRunNotes(run.notes) ?? [];
  return {
    notes,
    timed: toPlanRun({
      accuracy: run.accuracy,
      maxCombo: run.streak,
      score: run.score,
      timing: run.timing,
      onTimePct: run.onTimePct,
      noteLog: notes,
    }),
  };
};
