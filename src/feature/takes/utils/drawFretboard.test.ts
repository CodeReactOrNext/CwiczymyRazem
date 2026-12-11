import { describe, expect, it } from "vitest";

import { neckGeometry } from "./drawFretboard";

const STRIP = { x: 0, y: 810, width: 1920, height: 270 };

describe("neckGeometry", () => {
  it("gives open strings a slot left of the nut, and ends on the last fret", () => {
    const geo = neckGeometry(STRIP, { lo: 0, hi: 12 });
    expect(geo.fretCenter(0)).toBeLessThan(geo.fretWire(0));
    expect(geo.fretCenter(1)).toBeGreaterThan(geo.fretWire(0));
    expect(geo.fretCenter(1)).toBeLessThan(geo.fretWire(1));
    expect(geo.fretWire(12)).toBeCloseTo(geo.board.x + geo.board.width);
  });

  it("starts a higher position at the board's edge", () => {
    const geo = neckGeometry(STRIP, { lo: 4, hi: 16 });
    expect(geo.fretWire(4)).toBeCloseTo(geo.board.x);
    expect(geo.fretWire(16)).toBeCloseTo(geo.board.x + geo.board.width);
    expect(geo.fretCenter(5)).toBeGreaterThan(geo.board.x);
  });

  it("puts the high e on top and keeps every string on the board", () => {
    const geo = neckGeometry(STRIP, { lo: 0, hi: 12 });
    expect(geo.stringY(1)).toBeLessThan(geo.stringY(6));
    expect(geo.stringY(1)).toBeGreaterThan(geo.board.y);
    expect(geo.stringY(6)).toBeLessThan(geo.board.y + geo.board.height);
  });

  it("keeps notes from touching their neighbours", () => {
    const geo = neckGeometry(STRIP, { lo: 0, hi: 12 });
    expect(geo.noteRadius * 2).toBeLessThan(geo.fretCenter(2) - geo.fretCenter(1));
    expect(geo.noteRadius * 2).toBeLessThan(geo.stringY(2) - geo.stringY(1));
  });
});
