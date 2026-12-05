import { describe, expect, it } from "vitest";

import { hasLeaderboard, showsLeaderboard } from "./hasLeaderboard";

describe("hasLeaderboard", () => {
  it("keeps the board for a regular exercise", () => {
    expect(hasLeaderboard({ id: "spider_walk" })).toBe(true);
  });

  it("drops it for the configurable entry exercises", () => {
    expect(hasLeaderboard({ id: "scale_practice_configurable" })).toBe(false);
    expect(hasLeaderboard({ id: "chord_practice_configurable" })).toBe(false);
  });

  it("drops it for a generated exercise", () => {
    expect(
      hasLeaderboard({
        id: "scale_a_minor_pentatonic_ascending_descending_pos1",
        _generatorConfig: { rootNote: "A" },
      })
    ).toBe(false);
  });
});

describe("showsLeaderboard", () => {
  it("shows the board for an exercise played to a tab or a tempo", () => {
    expect(showsLeaderboard({ id: "spider_walk", tablature: [{} as never] })).toBe(true);
    expect(showsLeaderboard({ id: "chromatic", metronomeSpeed: { min: 60, max: 160, recommended: 90 } })).toBe(true);
    expect(showsLeaderboard({ id: "song_take", gpFileUrl: "https://example.com/song.gp" })).toBe(true);
  });

  it("hides it for an exercise nothing scores", () => {
    expect(showsLeaderboard({ id: "warm_up_stretch" })).toBe(false);
  });

  it("hides it where the exercise keeps no board", () => {
    expect(
      showsLeaderboard({
        id: "scale_practice_configurable",
        metronomeSpeed: { min: 60, max: 160, recommended: 90 },
      })
    ).toBe(false);
  });
});
