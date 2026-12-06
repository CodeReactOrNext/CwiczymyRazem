import { describe, expect, it } from "vitest";

import {
  getTimeToAssign,
  sumSkillMinutesByCategory,
  toSkillTimeGained,
} from "./sessionSkills";

describe("getTimeToAssign", () => {
  it("has the whole time to give out while no skill has minutes", () => {
    expect(getTimeToAssign(72, {})).toEqual({ kind: "start", minutes: 0 });
    expect(getTimeToAssign(72, { legato: 0 })).toEqual({
      kind: "start",
      minutes: 0,
    });
  });

  it("counts what is left across all categories", () => {
    expect(getTimeToAssign(72, { legato: 30, chords: 30 })).toEqual({
      kind: "left",
      minutes: 12,
    });
  });

  it("says when everything is given out, and by how much it went over", () => {
    expect(getTimeToAssign(60, { legato: 30, chords: 30 })).toEqual({
      kind: "done",
      minutes: 0,
    });
    expect(getTimeToAssign(60, { legato: 45, chords: 30 })).toEqual({
      kind: "over",
      minutes: 15,
    });
  });

  it("leaves out skills the catalogue no longer has", () => {
    expect(getTimeToAssign(30, { legato: 30, removed_skill: 9 })).toEqual({
      kind: "done",
      minutes: 0,
    });
  });
});

describe("sessionSkills", () => {
  it("adds each skill's minutes to its own category", () => {
    expect(
      sumSkillMinutesByCategory({
        legato: 10,
        tapping: 5,
        chords: 15,
        ear_training: 0,
      }),
    ).toEqual({ technique: 15, theory: 15, hearing: 0, creativity: 0 });
  });

  it("reports ms per skill, leaving out empty and unknown skills", () => {
    expect(
      toSkillTimeGained({ legato: 2, chords: 0, removed_skill: 9 }),
    ).toEqual({
      legato: 120_000,
    });
  });
});
