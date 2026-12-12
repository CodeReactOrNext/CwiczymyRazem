import { describe, expect, it } from "vitest";

import { placeLivePreview } from "./livePreviewPlace";

const viewport = { width: 1600, height: 900 };
const size = { width: 288, height: 162 };

describe("placeLivePreview", () => {
  it("sits in the bottom-right corner when nothing is in the way", () => {
    expect(placeLivePreview(size, viewport, [])).toEqual({ x: 1296, y: 722, width: 288, height: 162 });
  });

  it("climbs over the bottom bar", () => {
    const bar = { x: 0, y: 820, width: 1600, height: 80 };
    const spot = placeLivePreview(size, viewport, [bar])!;
    expect(spot.x).toBe(1296);
    expect(spot.y + spot.height).toBe(bar.y - 16);
  });

  it("climbs over the filmed tab too", () => {
    const bar = { x: 0, y: 820, width: 1600, height: 80 };
    const board = { x: 40, y: 300, width: 1520, height: 500 };
    const spot = placeLivePreview(size, viewport, [bar, board])!;
    expect(spot.y + spot.height).toBeLessThanOrEqual(board.y - 16);
  });

  it("moves to the left when the right side is full", () => {
    const rightColumn = { x: 1200, y: 0, width: 400, height: 900 };
    const spot = placeLivePreview(size, viewport, [rightColumn])!;
    expect(spot.x).toBe(16);
  });

  it("gives up when there is no room anywhere", () => {
    const everything = { x: 0, y: 100, width: 1600, height: 800 };
    expect(placeLivePreview(size, viewport, [everything])).toBeNull();
  });
});
