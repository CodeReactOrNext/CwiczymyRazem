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
  it("counts a like as one and a reply as a tenth", () => {
    expect(feedbackLikes(thread(1, 2, 3, 4))).toBe(5);
    expect(feedbackPopularity(thread(1, 2, 3, 10))).toBe(6);
  });

  it("puts likes first: one like outweighs nine replies", () => {
    const sorted = [
      thread(1, 0, 0, 9),
      thread(2, 1, 0, 0),
      thread(3, 0, 0, 0),
      thread(4, 0, 0, 3),
    ].sort(byPopularity);

    expect(sorted.map((entry) => entry.number)).toEqual([2, 1, 4, 3]);
  });

  it("lets replies break a tie in likes, and the newer thread a full tie", () => {
    const sorted = [
      thread(1, 2, 0, 0),
      thread(2, 0, 2, 5),
      thread(3, 1, 1, 0),
    ].sort(byPopularity);

    expect(sorted.map((entry) => entry.number)).toEqual([2, 3, 1]);
  });
});
