import type { Translate } from "lib/i18n/translate";
import { describe, expect, it } from "vitest";

import type { RequiredExercise } from "../types/scaleTree.types";
import {
  findBlocker,
  findPlayableBlocker,
  type NodeFacts,
  nodeName,
  prerequisiteName,
} from "./nodeNaming";

// Echoes the key and its values, so a test reads which string was picked.
const t: Translate = (key, options) =>
  typeof options === "object"
    ? `${key}(${Object.values(options).join(",")})`
    : key;

const req = (patternType: string, position: number, boxNumber?: number) =>
  ({ patternType, position, boxNumber }) as unknown as RequiredExercise;

const facts = (nodes: NodeFacts[]) => (id: string) => nodes.find((n) => n.id === id);

const gate: NodeFacts = { id: "min_pent_single_string", scaleType: "minor_pentatonic", status: "completed" };
const asc: NodeFacts = {
  id: "min_pent_pos8_asc",
  scaleType: "minor_pentatonic",
  status: "completed",
  prerequisites: [gate.id],
  requiredExercises: [req("ascending", 8, 1)],
};
const both: NodeFacts = {
  id: "min_pent_pos8_asc_desc",
  scaleType: "minor_pentatonic",
  status: "available",
  prerequisites: [asc.id],
  requiredExercises: [req("ascending_descending", 8, 1)],
};
const thirds: NodeFacts = {
  id: "min_pent_pos8_thirds",
  scaleType: "minor_pentatonic",
  status: "locked",
  prerequisites: [both.id],
  requiredExercises: [req("intervals_thirds", 8, 1)],
};
const fourths: NodeFacts = {
  id: "min_pent_pos8_fourths",
  scaleType: "minor_pentatonic",
  status: "locked",
  prerequisites: [thirds.id],
  requiredExercises: [req("intervals_fourths", 8, 1)],
};
const lookup = facts([gate, asc, both, thirds, fourths]);
const opts = { rootNote: "C", scaleType: "minor_pentatonic" };

describe("findBlocker", () => {
  it("skips prerequisites already passed", () => {
    expect(findBlocker(fourths, lookup)?.id).toBe(thirds.id);
    expect(findBlocker(asc, lookup)).toBeUndefined();
  });
});

describe("findPlayableBlocker", () => {
  it("is the blocker itself when it can be played", () => {
    expect(findPlayableBlocker(thirds, lookup)?.id).toBe(both.id);
  });

  it("walks past locked blockers to the nearest playable one", () => {
    expect(findPlayableBlocker(fourths, lookup)?.id).toBe(both.id);
  });

  it("gives up rather than loop on a cycle", () => {
    const a: NodeFacts = { id: "a", scaleType: "x", status: "locked", prerequisites: ["b"] };
    const b: NodeFacts = { id: "b", scaleType: "x", status: "locked", prerequisites: ["a"] };
    expect(findPlayableBlocker(a, facts([a, b]))).toBeUndefined();
  });
});

describe("names", () => {
  it("names a node by its row and pattern", () => {
    expect(nodeName(t, both, opts)).toBe("shape.box(1) · patterns.ascending_descending");
    expect(nodeName(t, both, { ...opts, short: true })).toBe(
      "shape.box(1) · patterns_short.ascending_descending",
    );
  });

  it("puts another tree's scale in front of its gate", () => {
    expect(nodeName(t, gate, opts)).toBe("node.single_string");
    expect(nodeName(t, gate, { ...opts, scaleType: "major_pentatonic" })).toBe(
      "scales.minor_pentatonic · node.single_string",
    );
  });

  it("names a step in the same row by its pattern alone", () => {
    expect(prerequisiteName(t, thirds, both, opts)).toBe("patterns.ascending_descending");
    expect(prerequisiteName(t, asc, gate, opts)).toBe("node.single_string");
  });
});
