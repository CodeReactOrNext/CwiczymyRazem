import { describe, expect, it } from "vitest";

import {
  DUEL_CATEGORIES,
  isEveryDuelCategory,
  normalizeDuelCategories,
  sharedDuelCategories,
} from "./duelCategories";

describe("normalizeDuelCategories", () => {
  it("keeps known groups once, in the pool's order", () => {
    expect(normalizeDuelCategories(["ear", "fingers", "ear"])).toEqual([
      "fingers",
      "ear",
    ]);
  });

  it("reads nothing usable as every group — old tickets and rubbish requests", () => {
    expect(normalizeDuelCategories(undefined)).toEqual([...DUEL_CATEGORIES]);
    expect(normalizeDuelCategories([])).toEqual([...DUEL_CATEGORIES]);
    expect(normalizeDuelCategories(["nope", 3])).toEqual([...DUEL_CATEGORIES]);
    expect(normalizeDuelCategories("ear")).toEqual([...DUEL_CATEGORIES]);
  });
});

describe("sharedDuelCategories", () => {
  it("is what both picked", () => {
    expect(
      sharedDuelCategories(["ear", "riffs"], ["riffs", "fretboard"]),
    ).toEqual(["riffs"]);
  });

  it("is empty when the picks don't meet", () => {
    expect(sharedDuelCategories(["ear"], ["fingers"])).toEqual([]);
  });

  it("treats a missing pick as every group", () => {
    expect(sharedDuelCategories(undefined, ["ear"])).toEqual(["ear"]);
  });
});

describe("isEveryDuelCategory", () => {
  it("is true only for the full set", () => {
    expect(isEveryDuelCategory([...DUEL_CATEGORIES])).toBe(true);
    expect(isEveryDuelCategory(["ear"])).toBe(false);
  });
});
