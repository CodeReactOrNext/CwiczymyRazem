import { describe, expect, it } from "vitest";

import { hasTitleTag, toggleTitleTag } from "./sessionTitleTags";

describe("toggleTitleTag", () => {
  it("builds the title from tags when nothing was typed", () => {
    expect(toggleTitleTag("", "Legato")).toBe("Legato");
    expect(toggleTitleTag("Legato", "Tapping")).toBe("Legato + Tapping");
  });

  it("keeps a typed title and adds the tag after it", () => {
    expect(toggleTitleTag("Evening practice", "Legato")).toBe(
      "Evening practice + Legato"
    );
  });

  it("removes only the tag, leaving the typed part", () => {
    expect(toggleTitleTag("Evening practice + Legato + Tapping", "Legato")).toBe(
      "Evening practice + Tapping"
    );
  });

  it("does not treat a tag word inside a typed part as the tag", () => {
    expect(toggleTitleTag("Legato runs", "Legato")).toBe("Legato runs + Legato");
  });

  it("copes with separators typed without spaces", () => {
    expect(toggleTitleTag("Scales+Legato", "Legato")).toBe("Scales");
  });
});

describe("hasTitleTag", () => {
  it("is true only for whole parts of the title", () => {
    expect(hasTitleTag("Evening practice + Legato", "Legato")).toBe(true);
    expect(hasTitleTag("Legato runs", "Legato")).toBe(false);
    expect(hasTitleTag("", "Legato")).toBe(false);
  });
});
