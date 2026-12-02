// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { STAGE_POOL_STYLE, WHITE_LIGHT, whiteStage } from "./stageLight";

describe("whiteStage", () => {
  it("lights the floor plain white at the white strength", () => {
    const stage = document.createElement("div");
    whiteStage(stage);
    expect(stage.style.getPropertyValue("--stage-c")).toBe("#f4f4f5");
    expect(stage.style.getPropertyValue("--stage-k")).toBe(String(WHITE_LIGHT));
  });

  it("does nothing without a stage", () => {
    expect(() => whiteStage(null)).not.toThrow();
  });
});

describe("STAGE_POOL_STYLE", () => {
  it("draws the pool from the stage's colour and strength", () => {
    expect(String(STAGE_POOL_STYLE.background)).toContain("var(--stage-c");
    expect(STAGE_POOL_STYLE.opacity).toBe("var(--stage-k, 0)");
  });
});
