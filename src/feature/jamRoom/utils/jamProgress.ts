import type { JamUnit } from "../data/jamChecklist";
import { JAM_ORDER, JAM_UNITS } from "../data/jamChecklist";

/** The first step on the path not ticked yet, or null when all of them are. */
export const nextStepId = (done: readonly number[]): number | null =>
  JAM_ORDER.find((id) => !done.includes(id)) ?? null;

/**
 * Where the bubble moves after `id` is ticked: the next unticked step further
 * down the path, else the first unticked one anywhere — the player may tick in
 * any order. Null when nothing is left.
 */
export const stepAfter = (id: number, done: readonly number[]): number | null => {
  const from = JAM_ORDER.indexOf(id);
  const later = JAM_ORDER.slice(from + 1).find((step) => !done.includes(step));
  return later ?? nextStepId(done);
};

export const unitOf = (stepId: number): JamUnit | null =>
  JAM_UNITS.find((unit) => unit.steps.includes(stepId)) ?? null;

export const unitDoneCount = (unit: JamUnit, done: readonly number[]) =>
  unit.steps.filter((id) => done.includes(id)).length;

export const isUnitComplete = (unit: JamUnit, done: readonly number[]) =>
  unitDoneCount(unit, done) === unit.steps.length;

/** Known step ids only, each once — the stored list may come from an older client. */
export const cleanDone = (done: readonly unknown[]): number[] =>
  done.filter(
    (id, i): id is number =>
      typeof id === "number" && JAM_ORDER.includes(id) && done.indexOf(id) === i,
  );

export const withStep = (done: readonly number[], id: number): number[] =>
  done.includes(id) ? [...done] : [...done, id];

export const withoutStep = (done: readonly number[], id: number): number[] =>
  done.filter((step) => step !== id);
