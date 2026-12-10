import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import { describe, expect, it } from "vitest";

import { createTempoRulerFromMeasures } from "../hooks/tempoBeatClock";
import { restCut } from "./restCut";

const bar = (beats: number): TablatureMeasure => ({
  timeSignature: [beats * 2, 8],
  beats: Array.from({ length: beats * 2 }, () => ({ duration: 0.5, notes: [] })),
});
const cut = (measures: TablatureMeasure[], bpm: number, endSec: number) =>
  restCut(measures, createTempoRulerFromMeasures(measures), bpm, endSec)?.beat ?? null;

describe("restCut", () => {
  // 60 BPM: a beat is a second.
  it("stops on the last bar line the round fits, across passes", () => {
    expect(cut([bar(4), bar(4)], 60, 30)).toBe(28);
    expect(cut([bar(4), bar(4)], 60, 28)).toBe(28);
  });

  it("stops on a whole beat in an odd meter", () => {
    // Bars end at 3.5, 7, 10.5, 14…
    expect(cut([bar(3.5)], 60, 11)).toBe(7);
  });

  it("has nowhere to stop in a bar longer than the round", () => {
    expect(cut([bar(4)], 10, 12)).toBeNull();
  });
});
