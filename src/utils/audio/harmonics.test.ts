import { describe, expect, it } from "vitest";

import { harmonicShift, matchesOvertone, soundsAtAnyOvertone } from "./harmonics";
import { getFrequencyFromTab, midiToFrequency } from "./noteUtils";
import { getTuningPreset } from "./tunings";

describe("harmonicShift", () => {
  it("leaves an ordinary note where it is written", () => {
    expect(harmonicShift({ fret: 7 })).toBe(0);
    expect(harmonicShift({ fret: 7, harmonicType: 0 })).toBe(0);
  });

  it("puts a natural harmonic at its overtone of the open string", () => {
    expect(harmonicShift({ fret: 12, harmonicType: 1 })).toBe(0);
    expect(harmonicShift({ fret: 7, harmonicType: 1 })).toBe(12);
    expect(harmonicShift({ fret: 19, harmonicType: 1 })).toBe(0);
    expect(harmonicShift({ fret: 5, harmonicType: 1 })).toBe(19);
    expect(harmonicShift({ fret: 4, harmonicType: 1 })).toBe(24);
    expect(harmonicShift({ fret: 3, harmonicType: 1 })).toBe(28);
  });

  it("leaves a natural harmonic at a fret with no node alone", () => {
    expect(harmonicShift({ fret: 1, harmonicType: 1 })).toBe(0);
  });

  it("puts artificial and tapped harmonics an octave above the fretted note", () => {
    expect(harmonicShift({ fret: 3, harmonicType: 2 })).toBe(12);
    expect(harmonicShift({ fret: 3, harmonicType: 3 })).toBe(12);
  });

  it("keeps pinch and semi harmonics at the fretted note", () => {
    expect(harmonicShift({ fret: 7, harmonicType: 4 })).toBe(0);
    expect(harmonicShift({ fret: 7, harmonicType: 5 })).toBe(0);
  });

  it("follows the string's tuning: the 5th-fret harmonic of a dropped D is D4", () => {
    const dropD = getTuningPreset("drop-d").offsets;
    const note = { fret: 5, harmonicType: 1 };
    const freq = getFrequencyFromTab(6, note.fret + harmonicShift(note), dropD);
    expect(freq).toBeCloseTo(midiToFrequency(62), 5);
  });
});

describe("soundsAtAnyOvertone", () => {
  it("is true only for pinch and semi harmonics", () => {
    expect([undefined, 0, 1, 2, 3, 4, 5].map(soundsAtAnyOvertone))
      .toEqual([false, false, false, false, false, true, true]);
  });
});

describe("matchesOvertone", () => {
  const a2 = 110;

  it("accepts the fretted note and its overtones", () => {
    expect(matchesOvertone(a2, a2, 45)).toBe(true);
    expect(matchesOvertone(a2 * 3, a2, 45)).toBe(true);
    expect(matchesOvertone(a2 * 5.02, a2, 45)).toBe(true);
  });

  it("rejects a pitch between overtones, below the note, or no pitch at all", () => {
    expect(matchesOvertone(a2 * 1.5, a2, 45)).toBe(false);
    expect(matchesOvertone(a2 / 2, a2, 45)).toBe(false);
    expect(matchesOvertone(0, a2, 45)).toBe(false);
  });
});
