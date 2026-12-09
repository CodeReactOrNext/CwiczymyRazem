import {
  type FeedbackBoardState,
  readBoardQuery,
  writeBoardQuery,
} from "feature/feedbackBoard/utils/feedbackQuery";
import { describe, expect, it } from "vitest";

const PLAIN: FeedbackBoardState = {
  status: "open",
  kind: "all",
  sort: "popular",
  mine: false,
  thread: null,
};

describe("feedback board query", () => {
  it("is the open list with nothing beside it by default", () => {
    expect(readBoardQuery({})).toEqual(PLAIN);
    expect(writeBoardQuery(PLAIN)).toEqual({});
  });

  it("keeps the filters, the order and the open thread together", () => {
    const state: FeedbackBoardState = {
      status: "closed",
      kind: "bug",
      sort: "newest",
      mine: true,
      thread: 86,
    };
    expect(writeBoardQuery(state)).toEqual({
      status: "closed",
      kind: "bug",
      sort: "newest",
      mine: "1",
      thread: "86",
    });
    expect(readBoardQuery(writeBoardQuery(state))).toEqual(state);
  });

  it("ignores a label, an order or a thread number that makes no sense", () => {
    for (const thread of ["", "0", "-3", "8x", "1.5", ["1", "2"]]) {
      expect(readBoardQuery({ thread }).thread).toBeNull();
    }
    expect(
      readBoardQuery({
        kind: "roadmap",
        status: "nope",
        sort: "random",
        mine: "yes",
      }),
    ).toEqual(PLAIN);
  });
});
