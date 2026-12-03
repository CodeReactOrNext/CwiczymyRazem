import { describe, expect, it } from "vitest";

import { onTimeTone, toPlanRun } from "./planRuns";
import type { RunNote } from "./timingGrade";

const timed = (count: number, ms: number): RunNote[] =>
  Array.from({ length: count }, (_, i) => ({ hit: true, timingMs: ms, cents: null, measure: i % 2 }));

describe("toPlanRun", () => {
  it("keeps a timed run with its numbers and its lean", () => {
    const noteLog = [...timed(10, 40), { hit: false, timingMs: null, cents: null, measure: 0 }];
    const timing = { 3: 8, 2: 2, 1: 0 };
    const precision = { medianOffsetMs: 40, biasMs: 40, measuredNotes: 10 };
    expect(toPlanRun({ accuracy: 90.6, maxCombo: 10, score: 900, timing, timingPrecision: precision, onTimePct: 80, noteLog })).toEqual({
      accuracy: 91,
      streak: 10,
      score: 900,
      timing,
      precision,
      onTimePct: 80,
      timedNotes: 10,
      notes: noteLog,
      lean: { kind: "lean", side: "late", ms: 40, bars: null },
    });
  });

  it("keeps nothing where there is no timing to show", () => {
    expect(toPlanRun(null)).toBeNull();
    expect(toPlanRun({ accuracy: 0, maxCombo: 0, onTimePct: 0, noteLog: [] })).toBeNull();
    // Hunts and strumming: no on-time figure.
    expect(toPlanRun({ accuracy: 80, maxCombo: 6, onTimePct: null, noteLog: timed(10, 0) })).toBeNull();
    expect(toPlanRun({ accuracy: 80, maxCombo: 6, onTimePct: 90, noteLog: null })).toBeNull();
  });
});

describe("onTimeTone", () => {
  it("colours the figure like most of the chart's dots", () => {
    expect([92, 85, 84, 60, 59].map(onTimeTone)).toEqual(["good", "good", "close", "close", "off"]);
  });
});
