import { describe, expect, it } from "vitest";

import { JAM_ORDER, JAM_UNITS } from "../data/jamChecklist";
import { cleanDone, isUnitComplete, nextStepId, stepAfter, unitOf, withoutStep, withStep } from "./jamProgress";

describe("jam progress", () => {
  it("starts at the first step and ends with nothing left", () => {
    expect(nextStepId([])).toBe(JAM_ORDER[0]);
    expect(nextStepId([...JAM_ORDER])).toBeNull();
  });

  it("finds the first step not ticked, whatever order they were ticked in", () => {
    expect(nextStepId([JAM_ORDER[1], JAM_ORDER[0]])).toBe(JAM_ORDER[2]);
    expect(nextStepId([JAM_ORDER[2]])).toBe(JAM_ORDER[0]);
  });

  it("moves on down the path after a tick, and back to the start when the rest is done", () => {
    const [a, b, c] = JAM_ORDER;
    expect(stepAfter(a, [a])).toBe(b);
    expect(stepAfter(b, [a, b])).toBe(c);
    const allButFirst = JAM_ORDER.slice(1);
    expect(stepAfter(JAM_ORDER[JAM_ORDER.length - 1], allButFirst)).toBe(a);
    expect(stepAfter(a, [...JAM_ORDER])).toBeNull();
  });

  it("knows each step's unit and when a unit is complete", () => {
    const unit = JAM_UNITS[0];
    expect(unitOf(unit.steps[0])).toBe(unit);
    expect(isUnitComplete(unit, unit.steps.slice(1))).toBe(false);
    expect(isUnitComplete(unit, [...unit.steps])).toBe(true);
  });

  it("ticks and unticks without duplicates", () => {
    expect(withStep([1], 1)).toEqual([1]);
    expect(withStep([1], 2)).toEqual([1, 2]);
    expect(withoutStep([1, 2], 1)).toEqual([2]);
  });

  it("drops unknown and repeated ids from a stored list", () => {
    expect(cleanDone([1, "2", 999, 1, 3])).toEqual([1, 3]);
  });
});
