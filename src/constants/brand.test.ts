import {
  BRAND_DESCRIPTION_LIMITS,
  BRAND_DESCRIPTIONS,
  BRAND_PROFILES,
  BRAND_SAME_AS,
  ORGANIZATION_JSON_LD,
} from "constants/brand";
import { describe, expect, it } from "vitest";

describe("brand", () => {
  it("keeps every description within the length it is pasted into", () => {
    for (const key of Object.keys(BRAND_DESCRIPTIONS) as Array<
      keyof typeof BRAND_DESCRIPTIONS
    >) {
      expect(BRAND_DESCRIPTIONS[key].length).toBeLessThanOrEqual(
        BRAND_DESCRIPTION_LIMITS[key],
      );
    }
  });

  it("puts profiles in sameAs but leaves the Discord invite out", () => {
    expect(BRAND_SAME_AS).toContain("https://www.instagram.com/riff.quest/");
    expect(BRAND_SAME_AS.some((url) => url.includes("discord"))).toBe(false);
    expect(ORGANIZATION_JSON_LD.sameAs).toEqual(BRAND_SAME_AS);
  });

  it("links every profile over https with a unique id", () => {
    const ids = BRAND_PROFILES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const profile of BRAND_PROFILES) {
      expect(profile.url.startsWith("https://")).toBe(true);
    }
  });
});
