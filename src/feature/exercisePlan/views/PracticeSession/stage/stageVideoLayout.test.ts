import { describe, expect, it } from "vitest";

import { STAGE_VIDEO_TAB_BOTTOM_PX, stageVideoLayout } from "./stageVideoLayout";

const WINDOWS: [number, number][] = [
  [1024, 600],
  [1280, 1024],
  [1366, 768],
  [1440, 810],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [3840, 2160],
];

describe("stageVideoLayout", () => {
  it.each(WINDOWS)("keeps the tab off the video at %i × %i", (width, height) => {
    for (const belowTitlebar of [false, true]) {
      const { video, tabHeight } = stageVideoLayout(width, height, belowTitlebar);
      const glassTop = height - STAGE_VIDEO_TAB_BOTTOM_PX - 24 - tabHeight;
      expect(video.top + video.height).toBeLessThan(glassTop);
      // The titlebar must not lie on it either.
      expect(video.top).toBeGreaterThanOrEqual(belowTitlebar ? 40 : 0);
    }
  });

  it.each(WINDOWS)("is at least the size YouTube recommends at %i × %i", (width, height) => {
    const { video } = stageVideoLayout(width, height, false);
    expect(video.width).toBeGreaterThanOrEqual(480);
    expect(video.height).toBeGreaterThanOrEqual(270);
    expect(video.width / video.height).toBeCloseTo(16 / 9, 1);
  });

  it.each(WINDOWS)("leaves a column each side of it at %i × %i", (width, height) => {
    const { video } = stageVideoLayout(width, height, false);
    expect(video.left / width).toBeGreaterThanOrEqual(0.235);
  });

  it("never goes under YouTube's smallest player", () => {
    expect(stageVideoLayout(800, 420, true).video.height).toBe(200);
  });
});
