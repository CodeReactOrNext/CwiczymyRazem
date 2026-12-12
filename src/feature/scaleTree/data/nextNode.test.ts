import { describe, expect, it } from "vitest";

import { boardOrder, findNextNode, findNextScale } from "./nextNode";
import { SCALE_TREE_NODES, SCALE_TREE_POSITIONS } from "./scaleTreeNodes";

// The real tree, every node locked unless a test says otherwise.
const tree = (statuses: Record<string, string> = {}) =>
  SCALE_TREE_NODES.map((node) => ({
    id: node.id,
    data: { status: statuses[node.id] ?? "locked" },
  }));

const allOf = (prefix: string, status: string) =>
  Object.fromEntries(
    SCALE_TREE_NODES.filter((node) => node.id.startsWith(`${prefix}_`)).map((node) => [
      node.id,
      status,
    ]),
  );

describe("boardOrder", () => {
  it("reads the gate first, then box by box, left to right", () => {
    const order = boardOrder("minor_pentatonic", tree()).map((node) => node.id);
    const [first, second] = SCALE_TREE_POSITIONS.minor_pentatonic;

    expect(order).toHaveLength(1 + SCALE_TREE_POSITIONS.minor_pentatonic.length * 7);
    expect(order.slice(0, 3)).toEqual([
      "min_pent_single_string",
      `min_pent_pos${first}_asc`,
      `min_pent_pos${first}_desc`,
    ]);
    expect(order[8]).toBe(`min_pent_pos${second}_asc`);
  });

  it("leaves out the nodes of other scales", () => {
    const order = boardOrder("major", tree());
    expect(order.every((node) => node.id.startsWith("major_"))).toBe(true);
  });
});

describe("findNextNode", () => {
  it("starts a fresh tree at its gate", () => {
    const nodes = tree({ min_pent_single_string: "available" });
    expect(findNextNode("minor_pentatonic", nodes)?.id).toBe("min_pent_single_string");
  });

  it("finishes the box before moving down to the next one", () => {
    const [first, second] = SCALE_TREE_POSITIONS.minor_pentatonic;
    const nodes = tree({
      min_pent_single_string: "completed",
      [`min_pent_pos${first}_asc`]: "completed",
      [`min_pent_pos${first}_desc`]: "available",
      [`min_pent_pos${second}_asc`]: "available",
    });
    expect(findNextNode("minor_pentatonic", nodes)?.id).toBe(`min_pent_pos${first}_desc`);
  });

  it("has nothing for a finished or a locked tree", () => {
    expect(findNextNode("minor_pentatonic", tree(allOf("min_pent", "completed")))).toBeUndefined();
    expect(findNextNode("dorian", tree())).toBeUndefined();
  });
});

describe("findNextScale", () => {
  it("leads a finished tree to the first scale in the list with something to play", () => {
    const nodes = tree({
      ...allOf("min_pent", "completed"),
      maj_pent_single_string: "available",
      nat_minor_single_string: "available",
    });
    expect(findNextScale("minor_pentatonic", nodes)).toEqual({
      scaleType: "major_pentatonic",
      node: expect.objectContaining({ id: "maj_pent_single_string" }),
    });
  });

  it("skips scales that are finished or still locked", () => {
    const nodes = tree({
      ...allOf("min_pent", "completed"),
      ...allOf("maj_pent", "completed"),
      nat_minor_single_string: "available",
    });
    expect(findNextScale("minor_pentatonic", nodes)?.scaleType).toBe("minor");
  });

  it("has nowhere to go when nothing else is open", () => {
    expect(findNextScale("minor_pentatonic", tree(allOf("min_pent", "completed")))).toBeUndefined();
  });
});
