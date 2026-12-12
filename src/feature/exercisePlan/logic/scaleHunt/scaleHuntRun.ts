export type ScaleHuntOrder = "any" | "up" | "down" | "upAndBack";
export type ScaleHuntHints = "all" | "roots" | "none";

export const SCALE_HUNT_ORDERS: readonly ScaleHuntOrder[] = ["any", "up", "down", "upAndBack"];
export const SCALE_HUNT_HINTS: readonly ScaleHuntHints[] = ["all", "roots", "none"];

/** Points for one note found with nothing on the neck. */
export const SCALE_HUNT_FIND_POINTS = 10;

/**
 * Share of the points a find pays under each hint level. "All notes" pays what
 * Note Hunt pays while it shows the note on the neck (SHOWN_NOTES_SCORE_FACTOR);
 * roots only sits between that and a bare neck.
 */
export const SCALE_HUNT_HINT_PAY: Record<ScaleHuntHints, number> = { all: 0.2, roots: 0.6, none: 1 };

export interface ScaleHuntRun {
  /** Notes found so far, counted along the whole run (both ways for up and back). */
  steps: number;
  /** Box notes (by pitch index) found on the current pass. Up and back starts
   *  the way down from the top note alone, so the neck fills in again. */
  found: number[];
  mistakes: number;
  score: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export type ScaleHuntOutcome =
  /** A box note, in turn. */
  | "found"
  /** A spot outside the box: a mistake. */
  | "wrong"
  /** A box note out of turn. No mistake, since it's in the scale; it just waits. */
  | "early"
  /** A note already found, in any order. Nothing happens. */
  | "repeat"
  /** The run is over. */
  | "over";

export const newScaleHuntRun = (): ScaleHuntRun => ({
  steps: 0,
  found: [],
  mistakes: 0,
  score: 0,
  startedAt: null,
  finishedAt: null,
});

/**
 * The pitch indexes in the order they must be found, or null for any order.
 * Up and back doesn't play the top note twice.
 */
export function scaleHuntSequence(order: ScaleHuntOrder, boxSize: number): number[] | null {
  const up = Array.from({ length: boxSize }, (_, i) => i);
  if (order === "up") return up;
  if (order === "down") return [...up].reverse();
  if (order === "upAndBack") return [...up, ...up.slice(0, -1).reverse()];
  return null;
}

/** Finds the run takes to complete. */
export const scaleHuntTotal = (order: ScaleHuntOrder, boxSize: number): number =>
  scaleHuntSequence(order, boxSize)?.length ?? boxSize;

/** The pitch index the run waits for next, or null in any order and once it's over. */
export function scaleHuntExpected(run: ScaleHuntRun, order: ScaleHuntOrder, boxSize: number): number | null {
  const sequence = scaleHuntSequence(order, boxSize);
  if (!sequence || run.steps >= sequence.length) return null;
  return sequence[run.steps];
}

export const isScaleHuntDone = (run: ScaleHuntRun, order: ScaleHuntOrder, boxSize: number): boolean =>
  run.steps >= scaleHuntTotal(order, boxSize);

interface ScaleHuntAnswer {
  /** The box note answered, by pitch index; null for a spot outside the box. */
  pitchIndex: number | null;
  order: ScaleHuntOrder;
  hints: ScaleHuntHints;
  boxSize: number;
  now: number;
}

/** One click (or one played note) applied to the run. */
export function answerScaleHunt(
  run: ScaleHuntRun,
  { pitchIndex, order, hints, boxSize, now }: ScaleHuntAnswer,
): { run: ScaleHuntRun; outcome: ScaleHuntOutcome } {
  if (isScaleHuntDone(run, order, boxSize)) return { run, outcome: "over" };
  const startedAt = run.startedAt ?? now;

  if (pitchIndex === null) {
    return { run: { ...run, startedAt, mistakes: run.mistakes + 1 }, outcome: "wrong" };
  }

  const expected = scaleHuntExpected(run, order, boxSize);
  if (expected !== null && expected !== pitchIndex) {
    return { run: { ...run, startedAt }, outcome: "early" };
  }
  if (expected === null && run.found.includes(pitchIndex)) {
    return { run: { ...run, startedAt }, outcome: "repeat" };
  }

  // The first find after the top note turns up and back around.
  const turning = order === "upAndBack" && run.steps === boxSize;
  const found = turning ? [boxSize - 1, pitchIndex] : [...run.found, pitchIndex];
  const steps = run.steps + 1;
  const finishedAt = steps >= scaleHuntTotal(order, boxSize) ? now : null;
  return {
    run: {
      ...run,
      steps,
      found,
      startedAt,
      finishedAt,
      score: run.score + Math.round(SCALE_HUNT_FIND_POINTS * SCALE_HUNT_HINT_PAY[hints]),
    },
    outcome: "found",
  };
}

/** "0:41" — how long the run took, from the first answer to the last find. */
export function formatScaleHuntTime(run: ScaleHuntRun): string {
  if (run.startedAt === null || run.finishedAt === null) return "0:00";
  const seconds = Math.max(1, Math.round((run.finishedAt - run.startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
