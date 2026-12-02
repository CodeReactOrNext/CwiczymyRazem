import { describe, expect, it } from "vitest";

import { RAYS_STRENGTH, raysBackground } from "./RewardRays";

describe("RAYS_STRENGTH", () => {
  it("shines brighter for a rarer pull, and never past full", () => {
    expect(RAYS_STRENGTH.Common).toBeLessThan(RAYS_STRENGTH.Uncommon);
    expect(RAYS_STRENGTH.Uncommon).toBeLessThan(RAYS_STRENGTH.Rare);
    expect(RAYS_STRENGTH.Rare).toBeLessThan(RAYS_STRENGTH.Epic);
    expect(RAYS_STRENGTH.Epic).toBeLessThan(RAYS_STRENGTH.Legendary);
    expect(Math.max(...Object.values(RAYS_STRENGTH))).toBeLessThanOrEqual(1);
  });
});

describe("raysBackground", () => {
  it("draws soft-edged rays and a core in the pull's colour, lightened towards white", () => {
    const bg = raysBackground("#a855f7");
    expect(bg).toContain("repeating-conic-gradient");
    expect(bg).toContain("radial-gradient");
    expect(bg).toContain("#a855f7");
    expect(bg).toContain("#fff)");
  });
});
