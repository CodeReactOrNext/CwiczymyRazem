import { describe, expect, it } from "vitest";

import { clockAfterIdle } from "./idleTime";

const MIN = 60 * 1000;

describe("clockAfterIdle", () => {
  // 30 min on the clock; the last touch was 10 min before the question, and
  // the answer came 4 min after it.
  const base = {
    clockMs: 30 * MIN,
    lastActivity: 100 * MIN,
    askedAt: 110 * MIN,
    answeredAt: 114 * MIN,
    floorMs: 0,
  };

  it("counts the quiet stretch and the wait when the player was practicing", () => {
    expect(clockAfterIdle({ ...base, stillPracticing: true })).toBe(34 * MIN);
  });

  it("takes the quiet stretch back when the player was away", () => {
    expect(clockAfterIdle({ ...base, stillPracticing: false })).toBe(20 * MIN);
  });

  it("never takes back time that was on the clock before the session", () => {
    expect(clockAfterIdle({ ...base, floorMs: 25 * MIN, stillPracticing: false })).toBe(25 * MIN);
  });

  it("ignores clocks that run backwards", () => {
    expect(clockAfterIdle({ ...base, answeredAt: 100 * MIN, stillPracticing: true })).toBe(30 * MIN);
    expect(clockAfterIdle({ ...base, lastActivity: 200 * MIN, stillPracticing: false })).toBe(30 * MIN);
  });
});
