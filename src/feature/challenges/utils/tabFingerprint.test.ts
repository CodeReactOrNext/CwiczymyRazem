import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import { describe, expect, it } from "vitest";

import { findMatchingTrack, shortFingerprint, tabDurationSec, tabFingerprint } from "./tabFingerprint";

const bar = (frets: number[], extra: Partial<TablatureMeasure> = {}): TablatureMeasure => ({
  timeSignature: [4, 4],
  beats: frets.map((fret) => ({ duration: 1, notes: [{ string: 6, fret }] })),
  ...extra,
});

describe("tabFingerprint", () => {
  it("is stable and 16 hex characters long", () => {
    const measures = [bar([0, 2, 3, 5]), bar([5, 3, 2, 0])];
    expect(tabFingerprint(measures)).toMatch(/^[0-9a-f]{16}$/);
    expect(tabFingerprint(measures)).toBe(tabFingerprint([bar([0, 2, 3, 5]), bar([5, 3, 2, 0])]));
  });

  it("changes when one note moves", () => {
    expect(tabFingerprint([bar([0, 2, 3, 5])])).not.toBe(tabFingerprint([bar([0, 2, 3, 7])]));
  });

  it("changes when the rhythm changes", () => {
    const eighths: TablatureMeasure = {
      timeSignature: [4, 4],
      beats: [{ duration: 0.5, notes: [{ string: 6, fret: 0 }] }, { duration: 0.5, notes: [{ string: 6, fret: 0 }] }],
    };
    const quarter: TablatureMeasure = { timeSignature: [4, 4], beats: [{ duration: 1, notes: [{ string: 6, fret: 0 }] }] };
    expect(tabFingerprint([eighths])).not.toBe(tabFingerprint([quarter]));
  });

  it("ignores effects and the order notes of a chord are stored in", () => {
    const plain: TablatureMeasure = {
      timeSignature: [4, 4],
      beats: [{ duration: 1, notes: [{ string: 5, fret: 2 }, { string: 6, fret: 0 }] }],
    };
    const decorated: TablatureMeasure = {
      timeSignature: [4, 4],
      tempoChange: 0.9,
      beats: [{ duration: 1, chordName: "E5", notes: [{ string: 6, fret: 0, isPalmMute: true }, { string: 5, fret: 2, isVibrato: true }] }],
    };
    expect(tabFingerprint([plain])).toBe(tabFingerprint([decorated]));
  });

  it("tells a dead note from a fretted one", () => {
    const dead: TablatureMeasure = { timeSignature: [4, 4], beats: [{ duration: 1, notes: [{ string: 6, fret: 0, isDead: true }] }] };
    expect(tabFingerprint([dead])).not.toBe(tabFingerprint([bar([0])]));
  });

  it("shortens to the 4·4 form the admin sees", () => {
    expect(shortFingerprint("9c4107ad11223344")).toBe("9c41·07ad");
  });
});

describe("findMatchingTrack", () => {
  const lead = { measures: [bar([0, 2, 3, 5])] };
  const rhythm = { measures: [bar([0, 0, 0, 0])] };
  const fingerprint = tabFingerprint(lead.measures);

  it("takes the expected track when it matches", () => {
    expect(findMatchingTrack([lead, rhythm], fingerprint, 0)).toBe(0);
  });

  it("finds the track elsewhere when the file's tracks were reordered", () => {
    expect(findMatchingTrack([rhythm, lead], fingerprint, 0)).toBe(1);
  });

  it("says -1 for another version", () => {
    expect(findMatchingTrack([rhythm], fingerprint, 0)).toBe(-1);
  });
});

describe("tabDurationSec", () => {
  it("is one pass of the tab at the given tempo", () => {
    // Two bars of four quarters at 120 BPM: 8 beats × 0.5 s.
    expect(tabDurationSec([bar([0, 0, 0, 0]), bar([0, 0, 0, 0])], 120)).toBeCloseTo(4);
  });

  it("is zero without a tempo or bars", () => {
    expect(tabDurationSec([], 120)).toBe(0);
    expect(tabDurationSec([bar([0])], 0)).toBe(0);
  });
});
