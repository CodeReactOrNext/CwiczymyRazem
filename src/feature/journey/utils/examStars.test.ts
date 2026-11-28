import { describe, expect, it } from "vitest";

import { accuracyToStars, nextStarGaps } from "./examStars";

describe("accuracyToStars", () => {
  it("grades on accuracy alone when timing isn't judged", () => {
    expect(accuracyToStars(92)).toBeNull();
    expect(accuracyToStars(93)).toBe(1);
    expect(accuracyToStars(96)).toBe(1);
    expect(accuracyToStars(97)).toBe(2);
    expect(accuracyToStars(98)).toBe(2);
    expect(accuracyToStars(99)).toBe(3);
    expect(accuracyToStars(100, null)).toBe(3);
  });

  it("never fails a run over its timing", () => {
    expect(accuracyToStars(93, 0)).toBe(1);
    expect(accuracyToStars(100, 0)).toBe(1);
  });

  it("holds the second and third star back until the timing is there", () => {
    expect(accuracyToStars(97, 89)).toBe(1);
    expect(accuracyToStars(97, 90)).toBe(2);
    expect(accuracyToStars(99, 94)).toBe(2);
    expect(accuracyToStars(99, 95)).toBe(3);
    expect(accuracyToStars(100, 89)).toBe(1);
  });

  it("doesn't let timing make up for missed notes", () => {
    expect(accuracyToStars(92, 100)).toBeNull();
    expect(accuracyToStars(96, 100)).toBe(1);
  });
});

describe("nextStarGaps", () => {
  it("names only what the next star is still missing", () => {
    // 98% with the timing already there: the third star asks for accuracy alone.
    expect(nextStarGaps(98, 97)).toEqual({ star: 3, gaps: [{ kind: "accuracy", target: 99, value: 98 }] });
    // Accuracy is there, the timing held the star back.
    expect(nextStarGaps(99, 92)).toEqual({ star: 3, gaps: [{ kind: "onTime", target: 95, value: 92 }] });
  });

  it("lists both when both fall short", () => {
    expect(nextStarGaps(95, 85)).toEqual({
      star: 2,
      gaps: [
        { kind: "accuracy", target: 97, value: 95 },
        { kind: "onTime", target: 90, value: 85 },
      ],
    });
  });

  it("asks the next star's timing, not the one after it", () => {
    // 100% but 85% on time sits on one star: the second wants 90%, not 95%.
    expect(nextStarGaps(100, 85)).toEqual({ star: 2, gaps: [{ kind: "onTime", target: 90, value: 85 }] });
  });

  it("never shows the run as already on the target", () => {
    expect(nextStarGaps(98.7, null)?.gaps[0].value).toBe(98);
  });

  it("says nothing for a fail or a full house", () => {
    expect(nextStarGaps(90, 100)).toBeNull();
    expect(nextStarGaps(99, 96)).toBeNull();
  });
});
