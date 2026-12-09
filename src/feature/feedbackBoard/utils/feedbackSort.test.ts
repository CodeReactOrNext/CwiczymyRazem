import {
  isFeedbackSort,
  rankFeedbackThreads,
  sortFeedbackThreads,
} from "feature/feedbackBoard/utils/feedbackSort";
import { describe, expect, it } from "vitest";

const thread = (
  number: number,
  createdAt: string,
  updatedAt: string,
  voteCount = 0,
) => ({
  number,
  createdAt,
  updatedAt,
  voteCount,
  discordLikeCount: 0,
  commentCount: 0,
});

const THREADS = [
  thread(1, "2026-12-01T10:00:00Z", "2026-12-08T10:00:00Z", 5),
  thread(2, "2026-12-03T10:00:00Z", "2026-12-03T10:00:00Z", 1),
  thread(3, "2026-12-02T10:00:00Z", "2026-12-09T10:00:00Z"),
];

const numbers = (list: { number: number }[]) => list.map((t) => t.number);

describe("sortFeedbackThreads", () => {
  it("puts the most liked first by default", () => {
    expect(numbers(sortFeedbackThreads(THREADS, "popular"))).toEqual([1, 2, 3]);
  });

  it("puts the last filed first", () => {
    expect(numbers(sortFeedbackThreads(THREADS, "newest"))).toEqual([2, 3, 1]);
  });

  it("puts the one with the latest activity first", () => {
    expect(numbers(sortFeedbackThreads(THREADS, "active"))).toEqual([3, 1, 2]);
  });

  it("breaks a tie with the higher number and leaves the input alone", () => {
    const same = [
      thread(4, "2026-12-05T10:00:00Z", "2026-12-05T10:00:00Z"),
      thread(7, "2026-12-05T10:00:00Z", "2026-12-05T10:00:00Z"),
    ];
    expect(numbers(sortFeedbackThreads(same, "newest"))).toEqual([7, 4]);
    expect(numbers(same)).toEqual([4, 7]);
  });

  it("gives each thread its place by number", () => {
    expect([...rankFeedbackThreads(THREADS, "newest")]).toEqual([
      [2, 0],
      [3, 1],
      [1, 2],
    ]);
  });

  it("knows its orders", () => {
    expect(isFeedbackSort("newest")).toBe(true);
    expect(isFeedbackSort("oldest")).toBe(false);
    expect(isFeedbackSort(undefined)).toBe(false);
  });
});
