import { describe, expect, it } from "vitest";

import {
  buildCardRevealTimeline,
  cardRevealCues,
  delayCardRevealTimeline,
} from "./cardRevealTimeline";

describe("buildCardRevealTimeline", () => {
  it("starts the mods after the last condition segment", () => {
    const t = buildCardRevealTimeline({
      conditionTier: 4,
      affixCount: 2,
      traitCount: 1,
    });
    const lastSegment = t.conditionAt + 3 * t.segmentStep;
    expect(t.affixAt).toBeGreaterThan(lastSegment);
  });

  it("starts the traits after the last mod line", () => {
    const t = buildCardRevealTimeline({
      conditionTier: 3,
      affixCount: 3,
      traitCount: 2,
    });
    expect(t.traitAt).toBeCloseTo(t.affixAt + 3 * t.affixStep);
  });

  it("goes straight to the traits when the item has no mods", () => {
    const t = buildCardRevealTimeline({
      conditionTier: 2,
      affixCount: 0,
      traitCount: 1,
    });
    expect(t.affixStep).toBe(0);
    expect(t.traitAt).toBe(t.affixAt);
  });

  it("shortens the step for a long list instead of the show running long", () => {
    const short = buildCardRevealTimeline({
      conditionTier: 5,
      affixCount: 2,
      traitCount: 1,
    });
    const long = buildCardRevealTimeline({
      conditionTier: 5,
      affixCount: 12,
      traitCount: 6,
    });
    expect(long.affixStep).toBeLessThan(short.affixStep);
    expect(long.affixStep * 12).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(long.traitStep * 6).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it("never holds the keys back longer than 1.4 s, nor shows them before 1.05 s", () => {
    const loaded = buildCardRevealTimeline({
      conditionTier: 5,
      affixCount: 12,
      traitCount: 6,
    });
    const bare = buildCardRevealTimeline({
      conditionTier: 1,
      affixCount: 0,
      traitCount: 0,
    });
    expect(loaded.keysAt).toBe(1.4);
    expect(bare.keysAt).toBe(1.05);
  });
});

describe("delayCardRevealTimeline", () => {
  it("moves every moment by the same amount and keeps the steps", () => {
    const t = buildCardRevealTimeline({
      conditionTier: 4,
      affixCount: 2,
      traitCount: 1,
    });
    const later = delayCardRevealTimeline(t, 0.15);
    expect(later.conditionAt).toBeCloseTo(t.conditionAt + 0.15);
    expect(later.levelAt).toBeCloseTo(t.levelAt + 0.15);
    expect(later.affixAt).toBeCloseTo(t.affixAt + 0.15);
    expect(later.traitAt).toBeCloseTo(t.traitAt + 0.15);
    expect(later.keysAt).toBeCloseTo(t.keysAt + 0.15);
    expect(later.segmentStep).toBe(t.segmentStep);
    expect(later.traitStep).toBe(t.traitStep);
  });
});

describe("cardRevealCues", () => {
  it("makes one sound per filled segment and per line, in time order per kind", () => {
    const counts = { conditionTier: 4, affixCount: 2, traitCount: 1 };
    const cues = cardRevealCues(buildCardRevealTimeline(counts), counts);
    expect(cues.filter((c) => c.kind === "segment")).toHaveLength(4);
    const lines = cues.filter((c) => c.kind === "line");
    expect(lines.map((c) => c.n)).toEqual([0, 1, 2]);
    expect(lines[2].at).toBeGreaterThan(lines[1].at);
  });
});
