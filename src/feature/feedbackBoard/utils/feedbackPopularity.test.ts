import { describe, expect, it } from "vitest";

import {
  byPopularity,
  feedbackLikes,
  feedbackPopularity,
} from "./feedbackPopularity";

const thread = (
  number: number,
  voteCount: number,
  discordLikeCount: number,
  commentCount: number,
) => ({ number, voteCount, discordLikeCount, commentCount });

describe("feedbackPopularity", () => {
  it("counts site +1s, Discord reactions and replies alike", () => {
    expect(feedbackLikes(thread(1, 2, 3, 4))).toBe(5);
    expect(feedbackPopularity(thread(1, 2, 3, 4))).toBe(9);
  });

  it("puts the most popular first and the newer of two equals on top", () => {
    const sorted = [
      thread(1, 0, 0, 1),
      thread(2, 1, 4, 0),
      thread(3, 0, 0, 0),
      thread(4, 0, 1, 0),
    ].sort(byPopularity);

    expect(sorted.map((entry) => entry.number)).toEqual([2, 4, 1, 3]);
  });
});
