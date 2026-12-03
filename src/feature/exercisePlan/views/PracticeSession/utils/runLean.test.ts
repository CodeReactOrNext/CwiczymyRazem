import { describe, expect, it } from "vitest";

import { getRunLean } from "./runLean";
import type { RunNote } from "./timingGrade";

/** `count` notes in bar `measure`, every one `ms` off the beat. */
const notes = (measure: number, ms: number, count = 4): RunNote[] =>
  Array.from({ length: count }, () => ({ hit: true, timingMs: ms, cents: null, measure }));

describe("getRunLean", () => {
  it("says nothing with too few timed notes", () => {
    expect(getRunLean(notes(0, 120, 7))).toBeNull();
    expect(getRunLean(null)).toBeNull();
    expect(getRunLean([...notes(0, 0, 4), { hit: false, timingMs: null, cents: null, measure: 1 }])).toBeNull();
  });

  it("calls a run inside the band right on the beat", () => {
    expect(getRunLean([...notes(0, 10), ...notes(1, -8), ...notes(2, 5)])).toEqual({ kind: "on_beat" });
  });

  it("names the stretch of bars that dragged", () => {
    const run = [...notes(0, 10), ...notes(1, 140), ...notes(2, 160), ...notes(3, 150), ...notes(4, 0)];
    expect(getRunLean(run)).toEqual({ kind: "lean", side: "late", ms: 150, bars: { from: 2, to: 4 } });
  });

  it("names a single bar that rushed", () => {
    const run = [...notes(0, 0), ...notes(1, -180), ...notes(2, 0)];
    expect(getRunLean(run)).toEqual({ kind: "lean", side: "early", ms: 180, bars: { from: 2, to: 2 } });
  });

  it("keeps the longest stretch, and breaks it where the side flips", () => {
    const run = [...notes(0, 130), ...notes(1, -130), ...notes(2, -140), ...notes(3, 0)];
    expect(getRunLean(run)).toMatchObject({ side: "early", bars: { from: 2, to: 3 } });
  });

  it("counts every pass of a looping tab towards its bar", () => {
    const run = [...notes(0, 0, 2), ...notes(1, 200, 2), ...notes(0, 0, 2), ...notes(1, 200, 2), ...notes(2, 0)];
    expect(getRunLean(run)).toMatchObject({ bars: { from: 2, to: 2 } });
  });

  it("reads every bar off the same way as the run leaning", () => {
    expect(getRunLean([...notes(0, 130), ...notes(1, 120)])).toEqual({ kind: "lean", side: "late", ms: 125, bars: null });
  });

  it("falls back to the whole run's lean when no bar stands out", () => {
    const run = [...notes(0, -40), ...notes(1, -30), ...notes(2, -50)];
    expect(getRunLean(run)).toEqual({ kind: "lean", side: "early", ms: 40, bars: null });
  });

  it("has nothing to single out in a one-bar tab, or without bars", () => {
    expect(getRunLean(notes(0, 150, 8))).toEqual({ kind: "lean", side: "late", ms: 150, bars: null });
    const unbarred = Array.from({ length: 8 }, () => ({ hit: true, timingMs: -60, cents: null }));
    expect(getRunLean(unbarred)).toEqual({ kind: "lean", side: "early", ms: 60, bars: null });
  });
});
