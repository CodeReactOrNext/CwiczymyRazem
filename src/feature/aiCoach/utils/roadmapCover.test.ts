import { describe, expect, it } from "vitest";

import {
  type CoverInput,
  type CoverStepState,
  type CoverVariant,
  drawRoadmapCover,
  hashString,
  pickCoverVariant,
  RIDGE_FORMS,
  TOPO_LAYOUTS,
  TOPO_RENDERS,
} from "./roadmapCover";

/** A 2D context that accepts every call and fails on a non-finite number. */
const fakeContext = () => {
  let calls = 0;
  const target: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(target, {
    get(store, key) {
      if (key in store) return store[key];
      return (...args: unknown[]) => {
        calls++;
        const bad = args.find(
          (arg) => typeof arg === "number" && !Number.isFinite(arg),
        );
        if (bad !== undefined) {
          throw new Error(`${String(key)} got ${String(bad)}`);
        }
      };
    },
    set(store, key, value) {
      store[key] = value;
      return true;
    },
  });
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls: () => calls,
  };
};

const road = (sizes: number[], done: number): CoverStepState[][] => {
  let n = 0;
  return sizes.map((size) =>
    Array.from({ length: size }, (): CoverStepState => {
      const state = n < done ? "done" : n === done ? "current" : "todo";
      n++;
      return state;
    }),
  );
};

const allVariants = (): CoverVariant[] => {
  const out: CoverVariant[] = [];
  for (let layout = 0; layout < TOPO_LAYOUTS; layout++) {
    for (let render = 0; render < TOPO_RENDERS; render++) {
      out.push({ family: "topo", layout, render, form: 0, dotted: false });
    }
  }
  for (let form = 0; form < RIDGE_FORMS; form++) {
    for (const dotted of [false, true]) {
      out.push({ family: "ridge", layout: 0, render: 0, form, dotted });
    }
  }
  return out;
};

describe("hashString", () => {
  it("is deterministic and never negative", () => {
    for (let i = 0; i < 2000; i++) {
      const value = hashString(`roadmap-${i}`);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBe(hashString(`roadmap-${i}`));
    }
  });
});

describe("pickCoverVariant", () => {
  it("gives a roadmap the same cover every time", () => {
    expect(pickCoverVariant("abc123")).toEqual(pickCoverVariant("abc123"));
  });

  it("stays in range and uses both families", () => {
    const families = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const v = pickCoverVariant(`id-${i}`);
      families.add(v.family);
      expect(v.layout).toBeLessThan(TOPO_LAYOUTS);
      expect(v.render).toBeLessThan(TOPO_RENDERS);
      expect(v.form).toBeLessThan(RIDGE_FORMS);
    }
    expect(families).toEqual(new Set(["topo", "ridge"]));
  });
});

describe("drawRoadmapCover", () => {
  const inputs: CoverInput[] = [
    { seed: "a", road: road([4, 5, 4, 3], 9), level: "Intermediate" },
    { seed: "b", road: road([6, 6, 5, 5, 4, 3], 29), level: "Advanced" },
    { seed: "c", road: road([3], 0), level: "Absolute Beginner" },
    { seed: "d", road: road([1, 1], 2) },
  ];
  // Desktop, featured, and the full-width strip on a phone.
  const boxes = [
    [160, 144],
    [224, 176],
    [350, 128],
  ];

  it("draws every variant without a non-finite coordinate", () => {
    for (const variant of allVariants()) {
      for (const input of inputs) {
        for (const [w, h] of boxes) {
          const { ctx, calls } = fakeContext();
          drawRoadmapCover(ctx, w, h, input, variant);
          expect(calls()).toBeGreaterThan(0);
        }
      }
    }
  });

  it("copes with a roadmap that has no steps", () => {
    const { ctx } = fakeContext();
    expect(() =>
      drawRoadmapCover(ctx, 160, 144, { seed: "empty", road: [[], []] }),
    ).not.toThrow();
  });
});
