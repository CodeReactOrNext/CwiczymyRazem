import { describe, expect, it } from "vitest";

import type { InventoryItem, ItemTrait } from "../types/arsenal.types";
import { DROPPABLE_GUITARS } from "./guitarDefinitions";
import { getMergeOffer, GUITAR_MERGE, planMerge } from "./merge";
import { getMergeTraitChoice, resolveMergeTraits } from "./mergeTraits";
import { TRAIT_DEFINITIONS } from "./traits";

const ids = TRAIT_DEFINITIONS.filter((t) => t.kind === "guitar").map(
  (t) => t.id,
);
const trait = (
  n: number,
  value = 5,
  params?: Record<string, string>,
): ItemTrait => ({ id: ids[n], value, ...(params ? { params } : {}) });

const holder = (id: string, ...traits: ItemTrait[]) => ({ id, traits });

describe("getMergeTraitChoice", () => {
  it("asks nothing when the copy being folded away has no traits", () => {
    expect(getMergeTraitChoice(holder("t", trait(0)), { id: "s" })).toBeNull();
  });

  it("asks nothing when the trait lands on a copy without one", () => {
    expect(getMergeTraitChoice({ id: "t" }, holder("s", trait(0)))).toBeNull();
  });

  it("asks when both have a different trait, with room for one", () => {
    const choice = getMergeTraitChoice(
      holder("t", trait(0)),
      holder("s", trait(1)),
    );
    expect(choice?.slots).toBe(1);
    expect(choice?.options.map((o) => o.itemId)).toEqual(["t", "s"]);
  });

  it("keeps as many as the better-equipped copy had, never more", () => {
    const choice = getMergeTraitChoice(
      holder("t", trait(0)),
      holder("s", trait(1), trait(2)),
    );
    expect(choice?.slots).toBe(2);
    expect(choice?.options).toHaveLength(3);
  });

  it("ignores traits the game no longer knows", () => {
    expect(
      getMergeTraitChoice(
        holder("t", trait(0)),
        holder("s", { id: "retired", value: 9 }),
      ),
    ).toBeNull();
  });
});

describe("resolveMergeTraits", () => {
  const target = holder("t", trait(0));
  const source = holder("s", trait(1));

  it("takes a trait that costs nothing, unasked", () => {
    expect(resolveMergeTraits({ id: "t" }, source)).toEqual([trait(1)]);
  });

  it("takes the better roll of a trait both have", () => {
    expect(
      resolveMergeTraits(holder("t", trait(0, 4)), holder("s", trait(0, 7))),
    ).toEqual([trait(0, 7)]);
    expect(
      resolveMergeTraits(holder("t", trait(0, 7)), holder("s", trait(0, 4))),
    ).toEqual([trait(0, 7)]);
  });

  it("makes the player pick between two brands of one trait", () => {
    const a = holder("t", trait(0, 4, { brand: "A" }));
    const b = holder("s", trait(0, 7, { brand: "B" }));
    expect(resolveMergeTraits(a, b)).toBeNull();
    expect(
      resolveMergeTraits(a, b, [{ itemId: "t", traitId: ids[0] }]),
    ).toEqual([trait(0, 4, { brand: "A" })]);
  });

  it("keeps the one picked, from either copy", () => {
    expect(
      resolveMergeTraits(target, source, [{ itemId: "s", traitId: ids[1] }]),
    ).toEqual([trait(1)]);
    expect(
      resolveMergeTraits(target, source, [{ itemId: "t", traitId: ids[0] }]),
    ).toEqual([trait(0)]);
  });

  it("refuses a pick that is missing, short, too long or not on offer", () => {
    const both = [
      { itemId: "t", traitId: ids[0] },
      { itemId: "s", traitId: ids[1] },
    ];
    expect(resolveMergeTraits(target, source)).toBeNull();
    expect(resolveMergeTraits(target, source, [])).toBeNull();
    expect(resolveMergeTraits(target, source, both)).toBeNull();
    expect(
      resolveMergeTraits(target, source, [{ itemId: "t", traitId: ids[1] }]),
    ).toBeNull();
  });

  it("refuses the same trait twice", () => {
    const a = holder("t", trait(0, 4, { brand: "A" }), trait(1));
    const b = holder("s", trait(0, 7, { brand: "B" }));
    expect(
      resolveMergeTraits(a, b, [
        { itemId: "t", traitId: ids[0] },
        { itemId: "s", traitId: ids[0] },
      ]),
    ).toBeNull();
  });
});

describe("merging copies with traits", () => {
  const guitar = DROPPABLE_GUITARS[0];
  const copy = (
    id: string,
    extra: Partial<InventoryItem> = {},
  ): InventoryItem => ({
    id,
    guitarId: guitar.id,
    acquiredAt: 1,
    isNew: false,
    year: guitar.yearTo,
    country: guitar.countries[0],
    condition: 0.5,
    ...extra,
  });
  const best = copy("best", { mergeBonus: 10, traits: [trait(0)] });
  const dupe = copy("dupe", { traits: [trait(1)] });

  it("says in the offer that there is a choice", () => {
    const offer = getMergeOffer([best, dupe], "dupe", GUITAR_MERGE);
    expect(offer?.traitChoice?.slots).toBe(1);
    expect(
      getMergeOffer([best, copy("plain")], "plain", GUITAR_MERGE),
    ).not.toHaveProperty("traitChoice");
  });

  it("leaves the copy in the stash until the player picked", () => {
    const plan = planMerge([best, dupe], ["dupe"], GUITAR_MERGE);
    expect(plan.merged).toBe(0);
    expect(plan.awaitingTraits).toEqual(["dupe"]);
    expect(plan.items).toEqual([best, dupe]);
  });

  it("merges with the pick", () => {
    const plan = planMerge([best, dupe], ["dupe"], GUITAR_MERGE, new Set(), {
      keepTraits: [{ itemId: "dupe", traitId: ids[1] }],
    });
    expect(plan.merged).toBe(1);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].id).toBe("best");
    expect(plan.items[0].traits).toEqual([trait(1)]);
  });

  it("carries a trait over in a sweep, and stops where one would be lost", () => {
    const plan = planMerge(
      [copy("best", { mergeBonus: 10 }), dupe, copy("two", { traits: [trait(2)] })],
      ["dupe", "two"],
      GUITAR_MERGE,
    );
    expect(plan.awaitingTraits).toEqual(["two"]);
    expect(plan.items.find((i) => i.id === "best")?.traits).toEqual([trait(1)]);
  });

  it("writes no traits field for copies that never had any", () => {
    const plan = planMerge([copy("a"), copy("b")], ["b"], GUITAR_MERGE);
    expect(plan.items[0]).not.toHaveProperty("traits");
  });
});
