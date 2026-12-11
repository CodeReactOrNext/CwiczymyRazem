import { describe, expect, it } from "vitest";

import {
  STAGE_TAB_MIN_PX,
  STAGE_VIDEO_TAB_MAX_PX,
  stageTabHeight,
  stageVideoTabHeight,
} from "./stageModeStore";

describe("stageTabHeight", () => {
  it("goes by the screen's width on a tall enough window", () => {
    expect(stageTabHeight(1440, 900)).toBe(352);
    expect(stageTabHeight(1920, 1080)).toBe(474);
  });

  it("leaves the wall its room on a low window, but never goes under a fifth of the width", () => {
    expect(stageTabHeight(1536, 800)).toBe(340);
    expect(stageTabHeight(1536, 600)).toBe(311);
  });

  it("stays readable on a narrow window and stops growing on a wide one", () => {
    expect(stageTabHeight(800, 500)).toBe(STAGE_TAB_MIN_PX);
    expect(stageTabHeight(5120, 2160)).toBe(stageTabHeight(3840, 2160));
  });
});

describe("stageVideoTabHeight", () => {
  it("is a fifth of the width, so the video keeps its size", () => {
    expect(stageVideoTabHeight(1440)).toBe(288);
    expect(stageVideoTabHeight(3840)).toBe(STAGE_VIDEO_TAB_MAX_PX);
  });
});
