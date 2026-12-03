import { describe, expect, it } from "vitest";

import { loopJump, moveLoopPoint } from "./abLoop";
import { formatClockPrecise } from "./courseProgress";

describe("loopJump", () => {
  const loop = { a: 10, b: 20 };

  it("sends the video back to A when it crosses B", () => {
    expect(loopJump(loop, 19.8, 20.1)).toBe(10);
    expect(loopJump(loop, 15, 16)).toBeNull();
  });

  it("leaves a seek past the loop alone", () => {
    expect(loopJump(loop, 30, 30.25)).toBeNull();
    expect(loopJump(loop, 5, 40)).toBe(10);
  });

  it("does nothing until B is set", () => {
    expect(loopJump({ a: 10, b: null }, 19, 21)).toBeNull();
    expect(loopJump(null, 19, 21)).toBeNull();
  });
});

describe("moveLoopPoint", () => {
  it("keeps A before B and both inside the video", () => {
    expect(moveLoopPoint({ a: 10, b: 20 }, "a", 25, 60)).toEqual({ a: 19.5, b: 20 });
    expect(moveLoopPoint({ a: 10, b: 20 }, "a", -3, 60)).toEqual({ a: 0, b: 20 });
    expect(moveLoopPoint({ a: 10, b: 20 }, "b", 5, 60)).toEqual({ a: 10, b: 10.5 });
    expect(moveLoopPoint({ a: 10, b: 20 }, "b", 99, 60)).toEqual({ a: 10, b: 60 });
    expect(moveLoopPoint({ a: 10, b: null }, "a", 12, 0)).toEqual({ a: 12, b: null });
  });
});

describe("formatClockPrecise", () => {
  it("shows tenths", () => {
    expect(formatClockPrecise(12.34)).toBe("0:12.3");
    expect(formatClockPrecise(59.96)).toBe("1:00.0");
  });
});
