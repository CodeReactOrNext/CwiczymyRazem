import { CASE_DEFINITIONS } from "feature/arsenal/data/caseDefinitions";
import { DROPPABLE_GUITARS_BY_RARITY } from "feature/arsenal/data/guitarDefinitions";
import { describe, expect, it } from "vitest";

import {
  buildRouletteStrip,
  BURST_AT_MS,
  COLOUR_SPEED,
  easeInOutQuad,
  easeOutQuart,
  flapAngle,
  FLY_HOLD_MS,
  KNOCK_COUNT,
  KNOCK_GAP_MS,
  PRELOAD_CAP_MS,
  REEL_LENGTH,
  REEL_WIN_INDEX,
  reelHoldMs,
  reelIndexAt,
  reelSpeed,
  reelTarget,
  reelTileLook,
  reelTileWidth,
  type StripItem,
} from "./reelMath";

const firstGuitar = (): StripItem => {
  const def = Object.values(DROPPABLE_GUITARS_BY_RARITY).find((pool) => pool?.length)![0];
  return { kind: "guitar", def };
};

describe("buildRouletteStrip", () => {
  it("puts the pull at the win index of a reel of the default length", () => {
    const win = firstGuitar();
    const strip = buildRouletteStrip(CASE_DEFINITIONS["premium-guitar"], win);
    expect(strip).toHaveLength(REEL_LENGTH);
    expect(strip[REEL_WIN_INDEX]).toBe(win);
  });

  it("fills a guitar-only case with guitars and a parts case with parts", () => {
    const guitars = buildRouletteStrip(CASE_DEFINITIONS["premium-guitar"], firstGuitar());
    expect(guitars.every((item) => item.kind === "guitar")).toBe(true);

    const parts = buildRouletteStrip(CASE_DEFINITIONS.parts, firstGuitar());
    expect(parts.filter((_, i) => i !== REEL_WIN_INDEX).every((item) => item.kind === "component")).toBe(true);
  });
});

describe("reel geometry", () => {
  it("lands the pull's tile under the pointer, wherever the jitter puts it", () => {
    for (const viewport of [390, 960]) {
      const w = reelTileWidth(viewport);
      for (const jitter of [-1, 0, 1]) {
        const x = reelTarget(REEL_WIN_INDEX, viewport, w, jitter);
        expect(reelIndexAt(x, viewport, w)).toBe(REEL_WIN_INDEX);
      }
    }
  });

  it("uses narrower tiles on a phone", () => {
    expect(reelTileWidth(390)).toBeLessThan(reelTileWidth(1280));
  });

  it("makes the centre tile the biggest and fades the far ones out", () => {
    const centre = reelTileLook(0);
    expect(centre).toEqual({ scale: 1.32, y: 0, rotateY: 0, opacity: 1 });
    expect(reelTileLook(1).scale).toBeLessThan(centre.scale);
    expect(reelTileLook(-1).rotateY).toBeGreaterThan(0);
    expect(reelTileLook(1).rotateY).toBeLessThan(0);
    expect(reelTileLook(10).opacity).toBeLessThan(0.1);
  });
});

describe("easing and timing", () => {
  it("eases from 0 to 1", () => {
    for (const ease of [easeOutQuart, easeInOutQuad]) {
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
    }
  });

  it("holds a better pull longer", () => {
    expect(reelHoldMs("Common")).toBeLessThan(reelHoldMs("Epic"));
    expect(reelHoldMs("Epic")).toBeLessThan(reelHoldMs("Legendary"));
    expect(reelHoldMs("Mythic")).toBe(reelHoldMs("Legendary"));
  });

  it("is done loading art before the case bursts", () => {
    expect(PRELOAD_CAP_MS).toBeLessThan(BURST_AT_MS);
    expect((KNOCK_COUNT - 1) * KNOCK_GAP_MS).toBeLessThan(BURST_AT_MS);
  });

  it("hands a pull with a card over sooner than any plain hold", () => {
    expect(FLY_HOLD_MS).toBeLessThan(reelHoldMs("Common"));
  });
});

describe("reelSpeed and flapAngle", () => {
  it("reads 0 when still and caps at 1", () => {
    expect(reelSpeed(0, 16)).toBe(0);
    expect(reelSpeed(500, 16)).toBe(1);
  });

  it("reads the same speed at 60 Hz and 120 Hz", () => {
    expect(reelSpeed(20, 1000 / 60)).toBeCloseTo(reelSpeed(10, 1000 / 120));
  });

  it("ignores direction (the ratchet runs back onto the pull)", () => {
    expect(reelSpeed(-12, 16)).toBe(reelSpeed(12, 16));
  });

  it("lets colour into the light only once the drum has slowed well down", () => {
    expect(COLOUR_SPEED).toBeGreaterThan(0);
    expect(COLOUR_SPEED).toBeLessThan(0.5);
  });

  it("bends the flapper further the faster the drum turns", () => {
    expect(flapAngle(1)).toBeLessThan(flapAngle(0));
    expect(flapAngle(0)).toBeLessThan(0);
  });
});
