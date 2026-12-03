import type { RunNote } from "./timingGrade";

/** Under this the run leans nowhere worth saying — TimingBreakdown's lean line too. */
export const LEAN_MS = 15;
/**
 * A bar whose notes typically sit further than this from the beat is off: the
 * green band of the "Timing, note by note" chart (NoteDeviationChart), so the
 * bars the strip names are the ones whose dots the player sees outside it.
 */
export const LEAN_BAR_MS = 100;
/** A bar is only named once this many of its notes could be timed. */
const MIN_BAR_TIMED_NOTES = 4;
/** And the run only leans either way once this many notes were timed at all —
 *  timingPrecision's MIN_TIMED_NOTES, below which one stray attack sets the median. */
const MIN_TIMED_NOTES = 8;

export type LeanSide = "early" | "late";

/** Where a run sat against the beat, in one line under the strip's title. */
export type RunLean =
  | { kind: "on_beat" }
  /** `bars` are the player's numbers, from 1; null when the whole run leaned. */
  | { kind: "lean"; side: LeanSide; ms: number; bars: { from: number; to: number } | null };

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const sideOf = (ms: number): LeanSide => (ms < 0 ? "early" : "late");

/**
 * The run against the beat. First the bars that dragged or rushed — the longest
 * stretch of neighbouring bars off the same way, every pass of a looping tab
 * counted towards its bar — then, with none standing out, where the run as a
 * whole leaned. null with too few timed notes to say.
 */
export const getRunLean = (noteLog: readonly RunNote[] | null | undefined): RunLean | null => {
  const timed = (noteLog ?? []).filter((note): note is RunNote & { timingMs: number } => note.timingMs !== null);
  if (timed.length < MIN_TIMED_NOTES) return null;

  const byBar = new Map<number, number[]>();
  for (const { measure, timingMs } of timed) {
    if (measure === undefined) continue;
    byBar.set(measure, [...(byBar.get(measure) ?? []), timingMs]);
  }
  const graded = [...byBar.entries()]
    .filter(([, offsets]) => offsets.length >= MIN_BAR_TIMED_NOTES)
    .map(([measure, offsets]) => ({ measure, offsets, lean: median(offsets) }))
    .sort((a, b) => a.measure - b.measure);

  // One bar on its own (a looping one-bar tab) is the whole run — nothing to single out.
  if (graded.length >= 2) {
    let best: typeof graded = [];
    let stretch: typeof graded = [];
    for (const bar of graded) {
      const prev = stretch[stretch.length - 1];
      const isOff = Math.abs(bar.lean) > LEAN_BAR_MS;
      const continues = prev && bar.measure === prev.measure + 1 && sideOf(prev.lean) === sideOf(bar.lean);
      stretch = !isOff ? [] : continues ? [...stretch, bar] : [bar];
      if (stretch.length > best.length) best = stretch;
    }
    // Every bar off the same way is the run leaning, not a few bars slipping.
    if (best.length > 0 && best.length < graded.length) {
      const offsets = best.flatMap((bar) => bar.offsets);
      const lean = median(offsets);
      return {
        kind: "lean",
        side: sideOf(lean),
        ms: Math.round(Math.abs(lean)),
        bars: { from: best[0].measure + 1, to: best[best.length - 1].measure + 1 },
      };
    }
  }

  const lean = median(timed.map((note) => note.timingMs));
  if (Math.abs(lean) < LEAN_MS) return { kind: "on_beat" };
  return { kind: "lean", side: sideOf(lean), ms: Math.round(Math.abs(lean)), bars: null };
};
