import { describe, expect, it } from "vitest";

import { isNewBest } from "./newBest";

const mic = (score: number, previousScore?: number) => ({
  micHighScore: { exerciseTitle: "Drill", score, accuracy: 97, previousScore },
});

describe("isNewBest", () => {
  it("is a best when the shown score beat an earlier one", () => {
    expect(
      isNewBest({
        exerciseRecords: mic(900, 700),
        micPerformance: { score: 900, accuracy: 97 },
      }),
    ).toBe(true);
    expect(
      isNewBest({
        exerciseRecords: {
          earTrainingHighScore: { exerciseTitle: "Ear", score: 40, previousScore: 30 },
        },
        earTrainingPerformance: { score: 40 },
      }),
    ).toBe(true);
  });

  it("reads a click exercise's record against the same shown score", () => {
    expect(
      isNewBest({
        exerciseRecords: {
          clickHighScore: { exerciseTitle: "Hunt", score: 50, accuracy: 90, previousScore: 20 },
        },
        micPerformance: { score: 50, accuracy: 90 },
      }),
    ).toBe(true);
  });

  it("says nothing on a first run, or on a log that can't tell", () => {
    const micPerformance = { score: 900, accuracy: 97 };

    expect(isNewBest({ exerciseRecords: mic(900, 0), micPerformance })).toBe(false);
    expect(isNewBest({ exerciseRecords: mic(900), micPerformance })).toBe(false);
    expect(isNewBest({ micPerformance })).toBe(false);
  });

  it("ignores a record left over from an earlier run of the session", () => {
    expect(
      isNewBest({
        exerciseRecords: mic(900, 700),
        micPerformance: { score: 650, accuracy: 80 },
      }),
    ).toBe(false);
  });
});
