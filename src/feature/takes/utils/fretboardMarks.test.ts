import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import { describe, expect, it } from "vitest";

import { flattenTab, marksAt, neckRange, PAST_BEATS } from "./fretboardMarks";

const measure = (beats: { notes: { string: number; fret: number; isDead?: boolean }[]; duration: number }[]) =>
  ({ beats, timeSignature: [4, 4] }) as TablatureMeasure;

/** Four quarter notes up the A minor pentatonic box, then a dead strum. */
const TAB: TablatureMeasure[] = [
  measure([
    { notes: [{ string: 6, fret: 5 }], duration: 1 },
    { notes: [{ string: 6, fret: 8 }], duration: 1 },
    { notes: [{ string: 5, fret: 5 }], duration: 1 },
    {
      notes: [
        { string: 5, fret: 7 },
        { string: 4, fret: 0, isDead: true },
      ],
      duration: 1,
    },
  ]),
];

describe("flattenTab", () => {
  it("keys notes as the note matcher does and places them in beats", () => {
    const { notes, totalBeats } = flattenTab(TAB);
    expect(totalBeats).toBe(4);
    expect(notes.map((note) => note.key)).toEqual(["0-0-0", "0-1-0", "0-2-0", "0-3-0"]);
    expect(notes[1]).toMatchObject({ string: 6, fret: 8, start: 1, end: 2 });
  });

  it("leaves dead notes out: they have no fret to light", () => {
    expect(flattenTab(TAB).notes.some((note) => note.string === 4)).toBe(false);
  });
});

describe("neckRange", () => {
  it("starts at the nut for low positions and shows twelve frets at least", () => {
    expect(neckRange([{ fret: 0 }, { fret: 3 }])).toEqual({ lo: 0, hi: 12 });
    expect(neckRange([{ fret: 5 }, { fret: 8 }])).toEqual({ lo: 4, hi: 16 });
  });

  it("reaches past the highest note", () => {
    expect(neckRange([{ fret: 12 }, { fret: 17 }])).toEqual({ lo: 11, hi: 23 });
  });

  it("stops at the 24th fret", () => {
    expect(neckRange([{ fret: 20 }, { fret: 24 }])).toEqual({ lo: 12, hi: 24 });
  });
});

describe("marksAt", () => {
  const tab = flattenTab(TAB);

  it("lights what sounds now, fades what was played, rings what is next", () => {
    const marks = marksAt(1.75, tab, { "0-0-0": 1, "0-1-0": true }, {});
    const byFret = (string: number, fret: number) => marks.find((mark) => mark.string === string && mark.fret === fret);
    expect(byFret(6, 8)).toMatchObject({ phase: "now", state: "hit", alpha: 1 });
    expect(byFret(6, 5)).toMatchObject({ phase: "past", state: "hit" });
    expect(byFret(6, 5)?.alpha).toBeCloseTo(1 - 0.75 / PAST_BEATS);
    expect(byFret(5, 5)).toMatchObject({ phase: "next", state: "open" });
    expect(byFret(5, 7)).toBeUndefined();
  });

  it("marks a miss", () => {
    const marks = marksAt(2.2, tab, {}, { "0-2-0": true });
    expect(marks.find((mark) => mark.phase === "now")).toMatchObject({ string: 5, fret: 5, state: "miss" });
  });

  it("wraps: the first note is next while the last one sounds", () => {
    const marks = marksAt(3.6, tab, {}, {});
    expect(marks.find((mark) => mark.phase === "now")).toMatchObject({ string: 5, fret: 7 });
    expect(marks.find((mark) => mark.phase === "next")).toMatchObject({ string: 6, fret: 5 });
  });

  it("draws what sounds now last, on top", () => {
    const marks = marksAt(1.75, tab, {}, {});
    expect(marks[marks.length - 1].phase).toBe("now");
  });
});
