import type { Exercise } from "../types/exercise.types";

/** What a break can be set to, in minutes. */
export const BREAK_MINUTES = [0.5, 1, 2, 3, 5, 10];
export const DEFAULT_BREAK_MINUTES = 2;

/**
 * A plan as the builder lists it: its exercises with the breaks between them as
 * rows of their own, so a break is dragged and removed like an exercise.
 *
 * Saved, a break is only `breakAfter` on the exercise before it. Nothing that
 * reads a plan — its length, the calendar, the session's exercises — has to
 * know that there is such a thing as a break.
 */
export type PlanRow =
  | { kind: "exercise"; id: string; exercise: Exercise; number: number }
  | { kind: "break"; id: string; minutes: number };

const breakRowId = (exerciseId: string) => `break:${exerciseId}`;

const withBreak = (exercise: Exercise, minutes: number | undefined): Exercise => {
  if (exercise.breakAfter === minutes) return exercise;
  const { breakAfter: _dropped, ...rest } = exercise;
  return minutes ? { ...rest, breakAfter: minutes } : rest;
};

export const toPlanRows = (exercises: Exercise[]): PlanRow[] =>
  exercises.flatMap((exercise, index): PlanRow[] => [
    { kind: "exercise", id: exercise.id, exercise, number: index + 1 },
    ...(exercise.breakAfter
      ? [{ kind: "break" as const, id: breakRowId(exercise.id), minutes: exercise.breakAfter }]
      : []),
  ]);

/**
 * The plan back from its rows. Two breaks that ended up side by side become the
 * longer of them, and one dragged above the first exercise goes under it.
 */
export const fromPlanRows = (rows: PlanRow[]): Exercise[] => {
  const exercises: Exercise[] = [];
  const breaks = new Map<number, number>();
  for (const row of rows) {
    if (row.kind === "exercise") {
      exercises.push(row.exercise);
    } else {
      const after = Math.max(0, exercises.length - 1);
      breaks.set(after, Math.max(breaks.get(after) ?? 0, row.minutes));
    }
  }
  return exercises.map((exercise, index) => withBreak(exercise, breaks.get(index)));
};

/** Moves one row of the list to another place. */
export const movePlanRow = (exercises: Exercise[], from: number, to: number): Exercise[] => {
  const rows = toPlanRows(exercises);
  const [moved] = rows.splice(from, 1);
  if (!moved) return exercises;
  rows.splice(to, 0, moved);
  return fromPlanRows(rows);
};

/** Takes an exercise out; a break that stood after it stays in its place. */
export const removePlanExercise = (exercises: Exercise[], id: string): Exercise[] =>
  fromPlanRows(toPlanRows(exercises).filter((row) => row.kind === "break" || row.id !== id));

/** Changes the break of one row; `null` takes it out. */
export const setBreakMinutes = (exercises: Exercise[], rowId: string, minutes: number | null): Exercise[] =>
  exercises.map((exercise) =>
    breakRowId(exercise.id) === rowId ? withBreak(exercise, minutes ?? undefined) : exercise,
  );

/**
 * Where a new break goes: the free gap closest to the middle of the plan, and
 * the plan's end once every gap has one — the next exercise lands after it.
 * -1 when there is nowhere left.
 */
const newBreakIndex = (exercises: Exercise[]): number => {
  const middle = (exercises.length - 2) / 2;
  let best = -1;
  for (let i = 0; i < exercises.length - 1; i++) {
    if (exercises[i].breakAfter) continue;
    if (best === -1 || Math.abs(i - middle) < Math.abs(best - middle)) best = i;
  }
  if (best !== -1) return best;
  const last = exercises.length - 1;
  return last >= 0 && !exercises[last].breakAfter ? last : -1;
};

export const canAddBreak = (exercises: Exercise[]): boolean => newBreakIndex(exercises) !== -1;

export const addBreak = (exercises: Exercise[], minutes: number = DEFAULT_BREAK_MINUTES): Exercise[] => {
  const at = newBreakIndex(exercises);
  return exercises.map((exercise, index) => (index === at ? withBreak(exercise, minutes) : exercise));
};

/**
 * A plan item swapped for a new version of itself (a song's other mode, a
 * regenerated scale) keeps what the plan set on it.
 */
export const keepPlanSettings = (from: Exercise, to: Exercise): Exercise => ({
  ...to,
  ...(from.breakAfter ? { breakAfter: from.breakAfter } : {}),
  ...(from.rests ? { rests: from.rests } : {}),
});

/** "30 s", or "2 min" with the minutes' own word. */
export const formatBreak = (minutes: number, minutesLabel: string): string =>
  minutes < 1 ? `${Math.round(minutes * 60)} s` : `${minutes} ${minutesLabel}`;

/** The break the session takes after an exercise: none after its last one. */
export const getBreakAfter = (exercises: Exercise[], index: number): number | null =>
  index < exercises.length - 1 ? exercises[index]?.breakAfter ?? null : null;
