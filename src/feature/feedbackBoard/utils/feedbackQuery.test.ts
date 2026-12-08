import {
  readBoardQuery,
  writeBoardQuery,
} from "feature/feedbackBoard/utils/feedbackQuery";
import { describe, expect, it } from "vitest";

describe("feedback board query", () => {
  it("is the open list with nothing beside it by default", () => {
    expect(readBoardQuery({})).toEqual({
      status: "open",
      kind: "all",
      thread: null,
    });
    expect(
      writeBoardQuery({ status: "open", kind: "all", thread: null }),
    ).toEqual({});
  });

  it("keeps the filters and the open thread together", () => {
    const state = { status: "closed", kind: "bug", thread: 86 } as const;
    expect(writeBoardQuery(state)).toEqual({
      status: "closed",
      kind: "bug",
      thread: "86",
    });
    expect(readBoardQuery(writeBoardQuery(state))).toEqual(state);
  });

  it("ignores a label or a thread number that makes no sense", () => {
    for (const thread of ["", "0", "-3", "8x", "1.5", ["1", "2"]]) {
      expect(readBoardQuery({ thread }).thread).toBeNull();
    }
    expect(readBoardQuery({ kind: "roadmap", status: "nope" })).toEqual({
      status: "open",
      kind: "all",
      thread: null,
    });
  });
});
