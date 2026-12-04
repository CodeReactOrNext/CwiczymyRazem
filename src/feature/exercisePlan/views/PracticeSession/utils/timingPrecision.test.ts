import { describe, expect, it } from "vitest";

import {
  bonusPoints,
  LOOSE_SPREAD_MS,
  MIN_TIMED_NOTES,
  summarizeTimingOffsets,
  TIMING_BONUS_MAX_SHARE,
  timingBonus,
  timingBonusShare,
  timingSpreadMs,
} from "./timingPrecision";

describe("summarizeTimingOffsets", () => {
  it("reads the typical distance and the lean off the offsets", () => {
    expect(
      summarizeTimingOffsets([-20, -10, -10, 0, 10, 20, 30, 40, -30]),
    ).toEqual({
      medianOffsetMs: 20,
      biasMs: 0,
      measuredNotes: 9,
    });
  });

  it("tells a run that rushes from one that drags", () => {
    expect(summarizeTimingOffsets(Array(10).fill(-25))?.biasMs).toBe(-25);
    expect(summarizeTimingOffsets(Array(10).fill(25))?.biasMs).toBe(25);
  });

  it("isn't moved by a single wild attack", () => {
    const offsets = [...Array(9).fill(10), 400];
    expect(summarizeTimingOffsets(offsets)?.medianOffsetMs).toBe(10);
  });

  it("says nothing about a run with too few timed notes", () => {
    expect(
      summarizeTimingOffsets(Array(MIN_TIMED_NOTES - 1).fill(5)),
    ).toBeNull();
  });
});

/** `n` offsets spread evenly around `center`, ±`half` ms. */
const evenRun = (n: number, center: number, half: number) =>
  Array.from({ length: n }, (_, i) => center - half + (2 * half * i) / (n - 1));

describe("timingSpreadMs", () => {
  it("doesn't count a steady lean as unevenness", () => {
    expect(timingSpreadMs(evenRun(21, 0, 20))).toBeCloseTo(timingSpreadMs(evenRun(21, -40, 20))!);
  });

  it("isn't moved by a single wild attack", () => {
    const tight = evenRun(20, 0, 10);
    expect(timingSpreadMs([...tight, 400])! - timingSpreadMs(tight)!).toBeLessThan(2);
  });

  it("says nothing about a run with too few timed notes", () => {
    expect(timingSpreadMs(Array(MIN_TIMED_NOTES - 1).fill(0))).toBeNull();
  });
});

describe("timingBonus", () => {
  const score = 133_404;
  const fullBonus = Math.round(score * TIMING_BONUS_MAX_SHARE);

  it("gives a dead-even run the whole bonus, and no more", () => {
    expect(timingBonus(score, Array(40).fill(-12), 40)).toBe(fullBonus);
  });

  it("gives a loose run nothing", () => {
    expect(timingBonus(score, evenRun(40, 0, LOOSE_SPREAD_MS * 3), 40)).toBe(0);
  });

  it("orders clean runs by how even they were", () => {
    const tight = timingBonus(score, evenRun(40, 0, 20), 40);
    const looser = timingBonus(score, evenRun(40, 0, 40), 40);
    expect(tight).toBeGreaterThan(looser);
    expect(looser).toBeGreaterThan(0);
  });

  it("stays subtle", () => {
    expect(fullBonus / score).toBeLessThanOrEqual(0.005);
  });

  it("still pays a clean run that timed a little over half its notes", () => {
    // A real perfect run: 175 hits, 100 of them with a measured attack.
    expect(timingBonus(132_567, evenRun(100, -10, 30), 175)).toBeGreaterThan(0);
  });

  it("gives nothing when too few hits had their attack measured", () => {
    expect(timingBonus(score, Array(10).fill(0), 40)).toBe(0);
  });

  it("gives nothing to a run that scored nothing", () => {
    expect(timingBonus(0, Array(40).fill(0), 40)).toBe(0);
  });
});

describe("timingBonusShare", () => {
  it("gives the counter the same points the saved score gets", () => {
    const offsets = evenRun(40, 5, 25);
    for (const score of [1, 999, 133_404, 250_017]) {
      expect(bonusPoints(score, timingBonusShare(offsets, 40))).toBe(timingBonus(score, offsets, 40));
    }
  });

  it("never goes over the cap", () => {
    expect(timingBonusShare(Array(40).fill(0), 40)).toBe(TIMING_BONUS_MAX_SHARE);
  });
});
