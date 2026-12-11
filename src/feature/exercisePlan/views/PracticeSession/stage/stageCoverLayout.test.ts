import { describe, expect, it } from "vitest";

import { COVER_FRAME_MIDDLE, stageCoverMiddle } from "./stageCoverLayout";

describe("stageCoverMiddle", () => {
  it("hangs the frame in its usual place on a tall enough window", () => {
    expect(stageCoverMiddle(1920, 1080)).toBe(COVER_FRAME_MIDDLE);
    expect(stageCoverMiddle(1600, 900)).toBe(COVER_FRAME_MIDDLE);
  });

  it("lifts it clear of the score on a laptop's window", () => {
    const middle = stageCoverMiddle(1536, 730);
    expect(middle).not.toBeNull();
    expect(middle as number).toBeLessThan(COVER_FRAME_MIDDLE);
  });

  it("goes up as the window gets shorter, then off the wall", () => {
    expect(stageCoverMiddle(1536, 710) as number).toBeLessThan(stageCoverMiddle(1536, 730) as number);
    expect(stageCoverMiddle(1536, 600)).toBeNull();
  });
});
