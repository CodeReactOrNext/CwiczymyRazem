import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearShapes, drawBar, drawShape, snapToPixel } from "./tabShapes";

type Call = [string, ...unknown[]];

function recordingContext() {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, prop: string) => prop in target ? target[prop] : (...args: unknown[]) => { calls.push([prop, ...args]); },
    set: (target, prop: string, value) => { target[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, named: (name: string) => calls.filter(([n]) => n === name) };
}

/** Stands in for OffscreenCanvas, keeping each one made and how its context was asked for. */
function stubOffscreenCanvas() {
  const made: { width: number; height: number; options: unknown }[] = [];
  vi.stubGlobal("OffscreenCanvas", class {
    options: unknown;
    constructor(public width: number, public height: number) { made.push(this); }
    getContext(_: string, options: unknown) { this.options = options; return recordingContext().ctx; }
  });
  return made;
}

beforeEach(clearShapes);
afterEach(() => { vi.unstubAllGlobals(); });

describe("snapToPixel", () => {
  it("moves a value to the nearest device pixel of the board's scale", () => {
    expect(snapToPixel(10.3, 2)).toBe(10.5);
    expect(snapToPixel(10.3, 1)).toBe(10);
    expect(snapToPixel(7.77, 1.66) * 1.66).toBeCloseTo(13, 10);
  });
});

describe("drawShape", () => {
  it("paints a shape once, off the GPU, then only blits it", () => {
    const made = stubOffscreenCanvas();
    const { ctx, named } = recordingContext();
    for (let i = 0; i < 5; i++) drawShape(ctx, 2, i * 30, 10, 22, 22, 5, "#facc15", "#9a7e0d", 1);

    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ width: 44, height: 44, options: { willReadFrequently: true } });
    expect(named("drawImage")).toHaveLength(5);
    expect(named("fill")).toHaveLength(0);
  });

  it("keeps one bitmap for each colour, edge and size", () => {
    const made = stubOffscreenCanvas();
    const { ctx } = recordingContext();
    drawShape(ctx, 2, 0, 0, 22, 22, 5, "#facc15");
    drawShape(ctx, 2, 0, 0, 22, 22, 5, "#22d3ee");
    drawShape(ctx, 2, 0, 0, 22, 22, 5, "#facc15", "#000000", 1);
    drawShape(ctx, 2, 0, 0, 30, 22, 5, "#facc15");
    drawShape(ctx, 2, 0, 0, 22, 22, 8, "#facc15");
    drawShape(ctx, 2, 0, 0, 22, 22, 5, "#facc15");
    expect(made).toHaveLength(5);
  });

  it("blits whole device pixels at a fractional scale, so nothing is resampled", () => {
    const made = stubOffscreenCanvas();
    const { ctx, named } = recordingContext();
    drawShape(ctx, 1.66, 10, 10, 22, 22, 5, "#facc15");
    const [, , , , w, h] = named("drawImage")[0] as [string, unknown, number, number, number, number];
    expect(w * 1.66).toBeCloseTo(made[0].width, 10);
    expect(h * 1.66).toBeCloseTo(made[0].height, 10);
  });

  it("draws straight on the board what is too wide to keep, or where there are no bitmaps", () => {
    const made = stubOffscreenCanvas();
    const { ctx, named } = recordingContext();
    drawShape(ctx, 2, 0, 0, 400, 22, 5, "#facc15");
    expect(made).toHaveLength(0);
    expect(named("fill")).toHaveLength(1);

    vi.stubGlobal("OffscreenCanvas", undefined);
    drawShape(ctx, 2, 0, 0, 22, 22, 5, "#facc15", "#000000", 1);
    expect(named("fill")).toHaveLength(3);
    expect(named("drawImage")).toHaveLength(0);
  });

  it("leaves the middle open when it is an edge alone", () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    const { ctx, named } = recordingContext();
    drawShape(ctx, 1, 0, 0, 22, 22, 5, "", "#facc15", 2);
    expect(named("fill")).toEqual([["fill", "evenodd"]]);
  });
});

describe("drawBar", () => {
  it("shares one end between bars of any length, meeting it without a gap", () => {
    const made = stubOffscreenCanvas();
    const { ctx, named } = recordingContext();
    drawBar(ctx, 2, 0, 100, 10, 9, "#facc15");
    drawBar(ctx, 2, 0, 900, 10, 9, "#facc15");

    expect(made).toHaveLength(1);
    const rects = named("fillRect") as [string, number, number, number, number][];
    const ends = named("drawImage") as unknown as [string, unknown, ...number[]][];
    expect(rects.map(([, x, , w]) => x + w)).toEqual(ends.map((e) => e[6]));
    expect(ends.map((e) => (e[6] as number) + (e[8] as number))).toEqual([100, 900]);
  });

  it("draws nothing for a bar shorter than its own end", () => {
    stubOffscreenCanvas();
    const { ctx, calls } = recordingContext();
    drawBar(ctx, 2, 10, 13, 0, 9, "#facc15");
    expect(calls).toHaveLength(0);
  });
});
