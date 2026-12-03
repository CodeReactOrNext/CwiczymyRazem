import { describe, expect, it } from "vitest";

import {
  getReachedFeedStreakMilestone,
  isFeedStreakMilestone,
} from "./streakMilestones";

describe("isFeedStreakMilestone", () => {
  it("announces the first week, two weeks and a month", () => {
    expect(isFeedStreakMilestone(7)).toBe(true);
    expect(isFeedStreakMilestone(14)).toBe(true);
    expect(isFeedStreakMilestone(30)).toBe(true);
  });

  it("then every 50 days and every full year", () => {
    expect([50, 100, 150, 200, 250, 300, 350, 400].every(isFeedStreakMilestone)).toBe(true);
    expect(isFeedStreakMilestone(365)).toBe(true);
    expect(isFeedStreakMilestone(730)).toBe(true);
  });

  it("stays quiet on every other day", () => {
    for (const days of [0, 1, 2, 3, 5, 6, 8, 13, 15, 21, 29, 31, 45, 60, 99, 101, 364, 366]) {
      expect(isFeedStreakMilestone(days), `${days}`).toBe(false);
    }
  });

  it("ignores numbers no streak can have", () => {
    expect(isFeedStreakMilestone(-50)).toBe(false);
    expect(isFeedStreakMilestone(50.5)).toBe(false);
    expect(isFeedStreakMilestone(Number.NaN)).toBe(false);
  });
});

describe("getReachedFeedStreakMilestone", () => {
  it("is the milestone when the session moved the streak onto it", () => {
    expect(getReachedFeedStreakMilestone(29, 30)).toBe(30);
    expect(getReachedFeedStreakMilestone(6, 7)).toBe(7);
  });

  it("does not repeat it for a second session the same day", () => {
    expect(getReachedFeedStreakMilestone(30, 30)).toBeNull();
  });

  it("is nothing off a milestone, or after the streak broke", () => {
    expect(getReachedFeedStreakMilestone(30, 31)).toBeNull();
    expect(getReachedFeedStreakMilestone(45, 1)).toBeNull();
  });
});
