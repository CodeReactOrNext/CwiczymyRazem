// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { readLessonLoop, storeLessonLoop } from "./loopStore";

describe("loopStore", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps a full loop per lesson and forgets a cleared one", () => {
    storeLessonLoop("cf_1", "a", { a: 10, b: 20 });
    expect(readLessonLoop("cf_1", "a")).toEqual({ a: 10, b: 20 });
    expect(readLessonLoop("cf_1", "b")).toBeNull();

    storeLessonLoop("cf_1", "a", null);
    expect(readLessonLoop("cf_1", "a")).toBeNull();
  });

  it("does not keep a loop without its end", () => {
    storeLessonLoop("cf_1", "a", { a: 10, b: null });
    expect(readLessonLoop("cf_1", "a")).toBeNull();
  });
});
