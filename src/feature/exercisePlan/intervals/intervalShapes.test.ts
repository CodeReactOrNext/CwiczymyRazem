import { describe, expect, it } from "vitest";

import { cellMidi, isWithinReach, shapeTargets } from "./intervalShapes";

const WHOLE_NECK = { startFret: 0, endFret: 12 };

describe("interval shapes", () => {
  it("finds both shapes of a minor 3rd: three frets up, or one string higher and two back", () => {
    // A on the low E string, fret 5 — the lesson's own diagram.
    const shapes = shapeTargets({ string: 6, fret: 5 }, 3, WHOLE_NECK);
    expect(shapes).toHaveLength(2);
    expect(shapes).toContainEqual({ string: 6, fret: 8 });
    expect(shapes).toContainEqual({ string: 5, fret: 3 });
  });

  it("bends the shape a fret where it crosses from the G string to the B string", () => {
    // A on the G string, fret 2: the minor 3rd one string up is only one fret back.
    expect(shapeTargets({ string: 3, fret: 2 }, 3, WHOLE_NECK)).toContainEqual({
      string: 2,
      fret: 1,
    });
  });

  it("gives the 4th and the 7ths a single shape away from the G–B pair", () => {
    expect(shapeTargets({ string: 6, fret: 5 }, 5, WHOLE_NECK)).toEqual([
      { string: 5, fret: 5 },
    ]);
    expect(shapeTargets({ string: 6, fret: 5 }, 10, WHOLE_NECK)).toEqual([
      { string: 4, fret: 5 },
    ]);
    expect(shapeTargets({ string: 6, fret: 5 }, 11, WHOLE_NECK)).toEqual([
      { string: 4, fret: 6 },
    ]);
  });

  it("does not count the same note name an octave up, three strings away", () => {
    // F on the low E, fret 1, in the window 0–3: the G# on the G string is a 10th.
    const shapes = shapeTargets({ string: 6, fret: 1 }, 3, {
      startFret: 0,
      endFret: 3,
    });
    expect(shapes).toEqual([]);
    expect(
      cellMidi({ string: 3, fret: 1 }) - cellMidi({ string: 6, fret: 1 }),
    ).toBe(15);
  });

  it("does not count the note below the root", () => {
    // F on the D string, fret 3: the G# a minor 3rd up is on the G string at fret 1
    // or the D string at fret 6; the G# on the low E string at fret 4 is below it.
    const shapes = shapeTargets({ string: 4, fret: 3 }, 3, WHOLE_NECK);
    expect(shapes).toHaveLength(2);
    expect(shapes).toContainEqual({ string: 3, fret: 1 });
    expect(shapes).toContainEqual({ string: 4, fret: 6 });
    expect(shapes).not.toContainEqual({ string: 6, fret: 4 });
  });

  it("drops a shape that runs off the window", () => {
    expect(
      shapeTargets({ string: 6, fret: 5 }, 3, { startFret: 5, endFret: 8 }),
    ).toEqual([{ string: 6, fret: 8 }]);
    expect(
      shapeTargets({ string: 6, fret: 5 }, 3, { startFret: 3, endFret: 6 }),
    ).toEqual([{ string: 5, fret: 3 }]);
  });

  it("keeps the answer inside a hand span of the root", () => {
    const anchor = { string: 6, fret: 5 };
    expect(isWithinReach({ string: 6, fret: 9 }, anchor)).toBe(true);
    expect(isWithinReach({ string: 6, fret: 10 }, anchor)).toBe(false);
    expect(isWithinReach({ string: 3, fret: 5 }, anchor)).toBe(false);
  });
});
