import roadmaps from "data/roadmaps";
import { describe, expect, it } from "vitest";

import { canOpenCuratedRoadmap, FREE_ROADMAP_ID } from "./roadmapAccess";

describe("canOpenCuratedRoadmap", () => {
  const other = "some-other-roadmap";

  it("names a roadmap that exists as the free one", () => {
    expect(roadmaps.some((roadmap) => roadmap.id === FREE_ROADMAP_ID)).toBe(
      true,
    );
  });

  it("opens the free roadmap for everyone", () => {
    expect(
      canOpenCuratedRoadmap(FREE_ROADMAP_ID, {
        isSupporter: false,
        started: false,
      }),
    ).toBe(true);
  });

  it("keeps the others for supporters", () => {
    expect(
      canOpenCuratedRoadmap(other, { isSupporter: false, started: false }),
    ).toBe(false);
    expect(
      canOpenCuratedRoadmap(other, { isSupporter: true, started: false }),
    ).toBe(true);
  });

  it("leaves a roadmap the player already started open", () => {
    expect(
      canOpenCuratedRoadmap(other, { isSupporter: false, started: true }),
    ).toBe(true);
  });
});
