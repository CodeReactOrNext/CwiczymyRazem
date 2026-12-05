import { describe, expect, it } from "vitest";

import type { JamTrack } from "../types/jam.types";
import { buildJamBacking, buildJamTablature } from "./jamBacking";

const generated: JamTrack = {
  id: "jt_1",
  name: "Slow blues",
  source: "generate",
  bpm: 72,
  bars: ["A7", "D7", "A7", "A7", "D7", "D7", "A7", "A7", "E7", "D7", "A7", "Bm7 E7"],
  style: "juke",
  done: [],
  createdAt: 0,
};

describe("jam backing", () => {
  it("lays the chords out as 4/4 bars of rests, two chords sharing a bar", () => {
    const measures = buildJamTablature(["A7", "Bm7 E7"]);
    expect(measures).toEqual([
      { timeSignature: [4, 4], beats: [{ duration: 4, notes: [], chordName: "A7" }] },
      {
        timeSignature: [4, 4],
        beats: [
          { duration: 2, notes: [], chordName: "Bm7" },
          { duration: 2, notes: [], chordName: "E7" },
        ],
      },
    ]);
  });

  it("gets a band that plays exactly the player's chords, in their style", () => {
    const backing = buildJamBacking(generated);
    expect(backing).not.toBeNull();
    expect(backing!.summary.source).toBe("tab");
    expect(backing!.summary.style).toBe("juke");
    expect(backing!.summary.chords.slice(0, 3)).toEqual(["A7", "D7", "A7"]);
    expect(backing!.tracks.length).toBeGreaterThan(0);
    expect(backing!.tracks.every((track) => track.generated)).toBe(true);
  });

  it("plays the same band every time for the same track", () => {
    expect(buildJamBacking(generated)).toEqual(buildJamBacking(generated));
  });

  it("has nothing to play without chords", () => {
    expect(buildJamBacking({ ...generated, bars: [] })).toBeNull();
  });
});
