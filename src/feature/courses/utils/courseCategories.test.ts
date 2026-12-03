import { describe, expect, it } from "vitest";

import { cleanCategories, courseCategories, splitMinutes } from "./courseCategories";

describe("courseCategories", () => {
  it("falls back to the single category of an older course", () => {
    expect(courseCategories({ category: "theory" })).toEqual(["theory"]);
    expect(courseCategories({ category: "theory", categories: [] })).toEqual(["theory"]);
    expect(courseCategories({ category: "theory", categories: ["technique", "theory"] })).toEqual([
      "technique",
      "theory",
    ]);
  });

  it("drops unknown and repeated categories", () => {
    expect(cleanCategories(["hearing", "nope", "hearing", "creativity"], ["technique"])).toEqual([
      "hearing",
      "creativity",
    ]);
    expect(cleanCategories("theory", ["technique"])).toEqual(["technique"]);
  });
});

describe("splitMinutes", () => {
  it("shares the minutes equally, the main category taking the remainder", () => {
    expect(splitMinutes(31, ["technique", "theory"])).toEqual({
      technique: 16,
      theory: 15,
      hearing: 0,
      creativity: 0,
    });
    expect(splitMinutes(10, ["hearing"])).toEqual({ technique: 0, theory: 0, hearing: 10, creativity: 0 });
  });
});
