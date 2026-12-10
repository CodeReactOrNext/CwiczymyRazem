import { describe, expect, it } from "vitest";

import type { Exercise } from "../types/exercise.types";
import { countRounds, formatClock, nextRestAt, supportsRests, syncRoundsDone } from "./rests";

describe("rests", () => {
  it("rests after every round but the last", () => {
    // Five minutes, a minute a round: rests at 1, 2, 3 and 4.
    expect([0, 1, 2, 3, 4].map((done) => nextRestAt(done, 60, 300))).toEqual([60, 120, 180, 240, null]);
    expect(countRounds(60, 300)).toBe(5);
  });

  it("plays a last scrap of a round on into the one before", () => {
    expect(nextRestAt(1, 60, 123)).toBeNull();
    expect(countRounds(60, 123)).toBe(2);
    expect(countRounds(60, 150)).toBe(3);
  });

  it("has one round when the exercise is shorter than it", () => {
    expect(nextRestAt(0, 120, 60)).toBeNull();
    expect(countRounds(120, 60)).toBe(1);
  });

  it("does not rest twice for the same round", () => {
    // The rest began on the bar line at 57 s; the clock resumes from there.
    expect(syncRoundsDone(1, 60, 57)).toBe(1);
    expect(nextRestAt(1, 60, 300)).toBe(120);
  });

  it("starts over with the clock", () => {
    expect(syncRoundsDone(3, 60, 0)).toBe(0);
    expect(syncRoundsDone(0, 60, 200)).toBe(3);
  });

  it("leaves out what runs to its own clock", () => {
    const base = { id: "x", timeInMinutes: 5 } as Exercise;
    expect(supportsRests(base)).toBe(true);
    expect(supportsRests({ ...base, isPlayalong: true })).toBe(false);
    expect(supportsRests({ ...base, songData: { songId: "s", title: "", artist: "", mode: "sections" } })).toBe(false);
    expect(supportsRests({ ...base, timeInMinutes: 0 })).toBe(false);
  });

  it("writes seconds as a clock", () => {
    expect(formatClock(30)).toBe("0:30");
    expect(formatClock(90)).toBe("1:30");
  });
});
