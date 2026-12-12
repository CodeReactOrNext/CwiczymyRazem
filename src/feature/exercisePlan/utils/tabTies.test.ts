import type {
  TablatureBeat,
  TablatureMeasure,
} from "feature/exercisePlan/types/exercise.types";
import { describe, expect, it } from "vitest";

import { clearSelectedNotes } from "./tabSelection";
import {
  countSelectedTies,
  importedTies,
  isRestBeat,
  settleTies,
  tiedLengths,
  toggleTiesInSelection,
} from "./tabTies";

const beat = (
  notes: TablatureBeat["notes"],
  extra: Partial<TablatureBeat> = {},
): TablatureBeat => ({
  notes,
  duration: 1,
  ...extra,
});
const bar = (...beats: TablatureBeat[]): TablatureMeasure => ({
  timeSignature: [4, 4],
  beats,
});

/** A block selection: beats `from`–`to` of one bar, on grid strings `s0`–`s1`. */
const block = (measure: number, from: number, to: number, s0 = 0, s1 = 5) => ({
  startMeasure: measure,
  startBeat: from,
  endMeasure: measure,
  endBeat: to,
  startString: s0,
  endString: s1,
});

describe("isRestBeat", () => {
  it("counts a held note as sound", () => {
    expect(isRestBeat(beat([]))).toBe(true);
    expect(isRestBeat(beat([], { ties: [] }))).toBe(true);
    expect(isRestBeat(beat([], { ties: [{ string: 3, fret: 5 }] }))).toBe(
      false,
    );
  });
});

describe("tiedLengths", () => {
  it("adds every beat a note is tied through, over the bar line", () => {
    const held = { string: 3, fret: 5 };
    const beats = [
      beat([{ string: 3, fret: 5 }], { duration: 2 }),
      beat([], { duration: 2, ties: [held] }),
      beat([], { duration: 1, ties: [held] }),
      beat([{ string: 3, fret: 7 }]),
    ];
    const lengths = tiedLengths(beats);
    expect(lengths.get(beats[0].notes[0])).toBe(3);
    expect(lengths.has(beats[3].notes[0])).toBe(false);
  });

  it("counts in the caller's own units", () => {
    const beats = [
      beat([{ string: 1, fret: 0 }]),
      beat([], { ties: [{ string: 1, fret: 0 }] }),
    ];
    expect(tiedLengths(beats, [0.5, 0.25]).get(beats[0].notes[0])).toBe(0.25);
  });

  it("holds nothing when the string stopped ringing before the tie", () => {
    const beats = [
      beat([{ string: 2, fret: 3 }]),
      beat([]),
      beat([], { ties: [{ string: 2, fret: 3 }] }),
    ];
    expect(tiedLengths(beats).size).toBe(0);
  });

  it("keeps one string held while another is picked", () => {
    const bass = { string: 6, fret: 3 };
    const beats = [
      beat([bass]),
      beat([{ string: 1, fret: 3 }], { ties: [bass] }),
      beat([{ string: 1, fret: 5 }], { ties: [bass] }),
    ];
    expect(tiedLengths(beats).get(beats[0].notes[0])).toBe(2);
  });
});

describe("settleTies", () => {
  it("leaves a sound tab as it was", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([], { ties: [{ string: 3, fret: 5 }] }),
      ),
    ];
    expect(settleTies(measures)).toBe(measures);
  });

  it("follows the held note to its new fret", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 7 }]),
        beat([], { ties: [{ string: 3, fret: 5 }] }),
      ),
    ];
    expect(settleTies(measures)[0].beats[1].ties).toEqual([
      { string: 3, fret: 7 },
    ]);
  });

  it("drops a tie with nothing to hold, and the empty field with it", () => {
    const measures = [
      bar(beat([]), beat([], { ties: [{ string: 3, fret: 5 }] })),
    ];
    expect(settleTies(measures)[0].beats[1]).toEqual({
      notes: [],
      duration: 1,
    });
  });

  it("lets a note picked on the string win over a tie", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([{ string: 3, fret: 5 }], { ties: [{ string: 3, fret: 5 }] }),
      ),
    ];
    expect(settleTies(measures)[0].beats[1].ties).toBeUndefined();
  });

  it("won't hold a muted note", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 0, isDead: true }]),
        beat([], { ties: [{ string: 3, fret: 0 }] }),
      ),
    ];
    expect(settleTies(measures)[0].beats[1].ties).toBeUndefined();
  });
});

describe("toggleTiesInSelection", () => {
  it("holds a note through the empty cells dragged after it", () => {
    const measures = [
      bar(beat([{ string: 3, fret: 5 }]), beat([]), beat([]), beat([])),
    ];
    const tied = toggleTiesInSelection(measures, block(0, 0, 2, 2, 2));
    expect(tied[0].beats.map((b) => b.ties)).toEqual([
      undefined,
      [{ string: 3, fret: 5 }],
      [{ string: 3, fret: 5 }],
      undefined,
    ]);
    expect(tied[0].beats[0].notes).toEqual([{ string: 3, fret: 5 }]);
  });

  it("turns a single cell picking the same fret again into a tie", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([{ string: 3, fret: 5 }]),
        beat([]),
        beat([]),
      ),
    ];
    const tied = toggleTiesInSelection(measures, block(0, 1, 1, 2, 2));
    expect(tied[0].beats[1]).toEqual({
      notes: [],
      duration: 1,
      ties: [{ string: 3, fret: 5 }],
    });
  });

  it("ties over the bar line", () => {
    const measures = [
      bar(beat([]), beat([]), beat([]), beat([{ string: 1, fret: 12 }])),
      bar(beat([])),
    ];
    const tied = toggleTiesInSelection(measures, {
      startMeasure: 1,
      startBeat: 0,
      endMeasure: 1,
      endBeat: 0,
      startString: 0,
      endString: 0,
    });
    expect(tied[1].beats[0].ties).toEqual([{ string: 1, fret: 12 }]);
    expect(tied[0]).toBe(measures[0]);
  });

  it("leaves another fret alone — a tie can't change the pitch", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([{ string: 3, fret: 7 }]),
        beat([]),
        beat([]),
      ),
    ];
    expect(toggleTiesInSelection(measures, block(0, 1, 1, 2, 2))).toBe(
      measures,
    );
  });

  it("unties a selection that holds ties", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([], { ties: [{ string: 3, fret: 5 }] }),
        beat([]),
        beat([]),
      ),
    ];
    const untied = toggleTiesInSelection(measures, block(0, 0, 3));
    expect(untied[0].beats[1]).toEqual({ notes: [], duration: 1 });
    expect(countSelectedTies(untied, block(0, 0, 3))).toBe(0);
  });
});

describe("clearSelectedNotes", () => {
  it("clears the ties it covers too", () => {
    const measures = [
      bar(
        beat([{ string: 3, fret: 5 }]),
        beat([], {
          ties: [
            { string: 3, fret: 5 },
            { string: 6, fret: 3 },
          ],
        }),
      ),
    ];
    const cleared = clearSelectedNotes(measures, block(0, 1, 1, 2, 2));
    expect(cleared[0].beats[1].ties).toEqual([{ string: 6, fret: 3 }]);
  });
});

describe("importedTies", () => {
  it("keeps well-formed ties, one per string", () => {
    expect(
      importedTies([
        { string: 3, fret: 5 },
        { string: 3, fret: 7 },
        { string: "x", fret: 1 },
        { string: 2, fret: -1 },
      ]),
    ).toEqual({ ties: [{ string: 3, fret: 5 }] });
    expect(importedTies(undefined)).toEqual({});
  });
});
