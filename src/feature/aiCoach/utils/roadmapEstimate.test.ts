import { describe, expect, it } from "vitest";

import { markStepPracticed } from "./roadmapEstimate";

describe("markStepPracticed", () => {
  it("flags a return path that leads back to a roadmap step", () => {
    expect(
      markStepPracticed("/ai-coach?roadmapId=r1&step=s1", "exercise"),
    ).toBe("/ai-coach?roadmapId=r1&step=s1&practiced=exercise");
    expect(markStepPracticed("/ai-coach?roadmapId=r1&step=s1", "song")).toBe(
      "/ai-coach?roadmapId=r1&step=s1&practiced=song",
    );
  });

  it("leaves every other return path as it is", () => {
    expect(markStepPracticed("/favorites", "exercise")).toBe("/favorites");
    expect(markStepPracticed("/ai-coach?roadmapId=r1", "exercise")).toBe(
      "/ai-coach?roadmapId=r1",
    );
    expect(markStepPracticed(undefined, "exercise")).toBeUndefined();
    const flagged = "/ai-coach?roadmapId=r1&step=s1&practiced=song";
    expect(markStepPracticed(flagged, "exercise")).toBe(flagged);
  });
});
