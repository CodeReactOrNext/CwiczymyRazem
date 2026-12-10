import type { RunNote } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";
import { describe, expect, it } from "vitest";

import { decodeRunNotes, encodeRunNotes, openDailyRun, packDailyRun, parseDailyRun } from "./dailyRun";

const notes: RunNote[] = [
  { hit: true, timingMs: -18, cents: null, measure: 0 },
  { hit: true, timingMs: null, cents: null, measure: 0 },
  { hit: false, timingMs: null, cents: null, measure: 12 },
  { hit: true, timingMs: 7, cents: -14, measure: 13 },
  { hit: false, timingMs: null, cents: 40, measure: 13 },
  { hit: true, timingMs: 0, cents: null },
];

describe("encodeRunNotes / decodeRunNotes", () => {
  it("gives back every note it wrote", () => {
    expect(encodeRunNotes(notes)).toBe("0,-18;0;12,x;13,7,-14;13,x,40;,0");
    expect(decodeRunNotes(encodeRunNotes(notes))).toEqual(notes);
    expect(decodeRunNotes(encodeRunNotes([]))).toEqual([]);
  });

  it("stays small on a long run", () => {
    const long = Array.from({ length: 1000 }, (_, i): RunNote => ({ hit: true, timingMs: -25.7, cents: null, measure: i % 16 }));
    expect(encodeRunNotes(long).length).toBeLessThan(8_000);
  });

  it("refuses a string it did not write", () => {
    expect(decodeRunNotes("0,12;<b>")).toBeNull();
    expect(decodeRunNotes("1".repeat(200_000))).toBeNull();
    expect(decodeRunNotes(Array(6000).fill("0,1").join(";"))).toBeNull();
  });
});

describe("parseDailyRun", () => {
  const sent = packDailyRun({ maxCombo: 3, onTimePct: 88, timing: { 1: 0, 2: 1, 3: 3 }, noteLog: notes });

  it("takes a run as the session packs it", () => {
    expect(parseDailyRun(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
  });

  it("drops anything else", () => {
    expect(parseDailyRun(undefined)).toBeNull();
    expect(parseDailyRun({ ...sent, notes: 5 })).toBeNull();
    expect(parseDailyRun({ ...sent, notes: "nope" })).toBeNull();
    expect(parseDailyRun({ ...sent, streak: -1 })).toBeNull();
    expect(parseDailyRun({ ...sent, timing: "x", extra: 1 })).toEqual({ ...sent, timing: null });
  });

  it("packs nothing where nothing was heard", () => {
    expect(packDailyRun({ maxCombo: 0, noteLog: notes })).toBeNull();
    expect(packDailyRun({ maxCombo: 4, noteLog: null })).toBeNull();
  });
});

describe("openDailyRun", () => {
  const saved = { streak: 3, onTimePct: 88, timing: null, notes: encodeRunNotes(notes), score: 900, accuracy: 91, updatedAt: 1 };

  it("opens as the summary's own run", () => {
    expect(openDailyRun(saved).timed).toMatchObject({ accuracy: 91, streak: 3, score: 900, onTimePct: 88, timedNotes: 3 });
  });

  it("has no timing to show where timing isn't judged", () => {
    expect(openDailyRun({ ...saved, onTimePct: null })).toMatchObject({ timed: null, notes });
  });
});
