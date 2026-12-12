import type { CommunityPlan } from "feature/exercisePlan/types/planStats.types";
import { describe, expect, it } from "vitest";

import {
  applyVote,
  isStoredPlanId,
  likedPercent,
  planCreatedMs,
  ratingScore,
  readPlanStats,
  sortCommunityPlans,
  voteDelta,
  withPlanStats,
} from "./planStats";

const plan = (
  id: string,
  stats: CommunityPlan["stats"],
  createdAt: Date = new Date("2026-01-01"),
): CommunityPlan =>
  ({
    id,
    title: id,
    description: "",
    difficulty: "medium",
    category: "technique",
    exercises: [],
    userId: "author",
    image: null,
    createdAt,
    stats,
  }) as CommunityPlan;

describe("readPlanStats", () => {
  it("fills missing and broken counters with zero", () => {
    expect(readPlanStats(undefined)).toEqual({ plays: 0, views: 0, up: 0, down: 0 });
    expect(readPlanStats({ plays: 4, views: "x", up: -2, down: 1.7 })).toEqual({
      plays: 4,
      views: 0,
      up: 0,
      down: 1,
    });
  });
});

describe("votes", () => {
  it("moves one counter per change of mind", () => {
    expect(voteDelta(null, "up")).toEqual({ up: 1, down: 0 });
    expect(voteDelta("up", "down")).toEqual({ up: -1, down: 1 });
    expect(voteDelta("down", null)).toEqual({ up: 0, down: -1 });
    expect(voteDelta("up", "up")).toEqual({ up: 0, down: 0 });
  });

  it("never takes a counter below zero", () => {
    const stats = { plays: 0, views: 0, up: 0, down: 0 };
    expect(applyVote(stats, "up", null)).toEqual(stats);
  });
});

describe("likedPercent", () => {
  it("stays empty until three ratings", () => {
    expect(likedPercent({ plays: 0, views: 0, up: 2, down: 0 })).toBeNull();
    expect(likedPercent({ plays: 0, views: 0, up: 2, down: 1 })).toBe(67);
  });
});

describe("ratingScore", () => {
  it("puts a well-rated plan with many ratings above a single thumb up", () => {
    const many = { plays: 0, views: 0, up: 48, down: 3 };
    const one = { plays: 0, views: 0, up: 1, down: 0 };
    expect(ratingScore(many)).toBeGreaterThan(ratingScore(one));
    expect(ratingScore({ plays: 0, views: 0, up: 0, down: 0 })).toBe(0);
  });
});

describe("sortCommunityPlans", () => {
  const plans = [
    plan("quiet", undefined, new Date("2026-12-01")),
    plan("popular", { plays: 40, views: 90, up: 3, down: 3 }),
    plan("seen", { plays: 40, views: 120 }),
    plan("loved", { plays: 5, views: 10, up: 30, down: 0 }),
  ];

  it("Popular: plays, then views", () => {
    expect(sortCommunityPlans(plans, "popular").map((p) => p.id)).toEqual([
      "seen",
      "popular",
      "loved",
      "quiet",
    ]);
  });

  it("Top rated: the better-evidenced score first, unrated last", () => {
    expect(sortCommunityPlans(plans, "top").map((p) => p.id)).toEqual([
      "loved",
      "popular",
      "seen",
      "quiet",
    ]);
  });

  it("New: newest first", () => {
    expect(sortCommunityPlans(plans, "new")[0].id).toBe("quiet");
  });

  it("does not reorder the list it was given", () => {
    const before = plans.map((p) => p.id);
    sortCommunityPlans(plans, "popular");
    expect(plans.map((p) => p.id)).toEqual(before);
  });
});

describe("planCreatedMs", () => {
  it("reads a Firestore timestamp as well as a Date", () => {
    expect(planCreatedMs({ createdAt: { seconds: 10 } as unknown as Date })).toBe(10_000);
    expect(planCreatedMs({ createdAt: new Date(5) })).toBe(5);
    expect(planCreatedMs({ createdAt: undefined })).toBe(0);
  });
});

describe("isStoredPlanId", () => {
  it("tells a Firestore auto id from a built-in slug", () => {
    expect(isStoredPlanId("aB3dE5gH7jK9mN1pQ3sT")).toBe(true);
    expect(isStoredPlanId("daily-warmup")).toBe(false);
    expect(isStoredPlanId("exercise-aB3dE5gH7jK9mN1pQ3s")).toBe(false);
    expect(isStoredPlanId(null)).toBe(false);
  });
});

describe("withPlanStats", () => {
  it("replaces one plan's counters only", () => {
    const stats = { plays: 1, views: 2, up: 3, down: 4 };
    const next = withPlanStats([plan("a", undefined), plan("b", undefined)], "b", stats);
    expect(next?.[0].stats).toBeUndefined();
    expect(next?.[1].stats).toEqual(stats);
  });
});
