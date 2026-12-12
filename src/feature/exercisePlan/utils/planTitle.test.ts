import { describe, expect, it } from "vitest";

import { displayPlanTitle } from "./planTitle";

describe("displayPlanTitle", () => {
  it.each([
    ["★ SPEED BUILDER ★", "Speed builder"],
    ["!!! Morning warm-up 2026-06-14", "Morning warm-up"],
    ["CAGED SYSTEM DRILLS", "CAGED system drills"],
    ["___my legato plan", "My legato plan"],
    ["1. ULTIMATE SHRED 05/11/26", "1. Ultimate shred"],
    ["Daily routine (Jun 14)", "Daily routine"],
    ["ŁATWE AKORDY", "Łatwe akordy"],
  ])("%s → %s", (raw, shown) => {
    expect(displayPlanTitle(raw)).toBe(shown);
  });

  it("leaves a tidy name alone", () => {
    expect(displayPlanTitle("Blues improv kit")).toBe("Blues improv kit");
    expect(displayPlanTitle("Sweep picking 101")).toBe("Sweep picking 101");
    expect(displayPlanTitle("3 notes per string")).toBe("3 notes per string");
    expect(displayPlanTitle("BPM ladder")).toBe("BPM ladder");
  });

  it("keeps mixed case as the author wrote it", () => {
    expect(displayPlanTitle("ii-V-I in all keys")).toBe("ii-V-I in all keys");
    expect(displayPlanTitle("iv chords")).toBe("iv chords");
    expect(displayPlanTitle("SRV style shuffle")).toBe("SRV style shuffle");
    expect(displayPlanTitle("1 Mayhem riff")).toBe("1 Mayhem riff");
  });

  it("shows the saved name when tidying would leave nothing", () => {
    expect(displayPlanTitle("2026-06-14")).toBe("2026-06-14");
    expect(displayPlanTitle("★★★")).toBe("★★★");
  });
});
