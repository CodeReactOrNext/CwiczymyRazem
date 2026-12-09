import {
  getEffectiveSongTuning,
  getSharedSongTuning,
  isSongTuningId,
  moveTuningVote,
  resolveSharedTuning,
  songTuningLabel,
} from "feature/songs/utils/songTuning";
import { describe, expect, it } from "vitest";

describe("resolveSharedTuning", () => {
  it("leaves the song on the default when nobody voted", () => {
    expect(resolveSharedTuning(undefined, {})).toBeNull();
    expect(resolveSharedTuning("drop-d", {})).toBeNull();
  });

  it("gives a song with no shared tuning its first vote", () => {
    expect(resolveSharedTuning(undefined, { "drop-d": 1 })).toBe("drop-d");
  });

  it("keeps the current tuning on a tie", () => {
    expect(resolveSharedTuning("drop-d", { "drop-d": 2, "drop-c": 2 })).toBe("drop-d");
  });

  it("does not let one vote override a majority", () => {
    expect(resolveSharedTuning("drop-d", { "drop-d": 12, "drop-c": 1 })).toBe("drop-d");
  });

  it("switches once another tuning has more votes", () => {
    expect(resolveSharedTuning("drop-d", { "drop-d": 2, "drop-c": 3 })).toBe("drop-c");
  });

  it("hands the place on when the current tuning lost every vote", () => {
    expect(resolveSharedTuning("drop-d", { "drop-c": 1 })).toBe("drop-c");
  });

  it("ignores unknown and bass tuning ids", () => {
    expect(resolveSharedTuning(undefined, { "bass-drop-d": 5, nope: 3 })).toBeNull();
  });

  it("breaks a tie among newcomers the same way every time", () => {
    expect(resolveSharedTuning(undefined, { "drop-d": 1, "drop-c": 1 })).toBe("drop-c");
  });
});

describe("moveTuningVote", () => {
  it("adds a first vote", () => {
    expect(moveTuningVote({}, null, "drop-d")).toEqual({ "drop-d": 1 });
  });

  it("moves a vote and drops a tuning with none left", () => {
    expect(moveTuningVote({ "drop-d": 1, standard: 2 }, "drop-d", "standard")).toEqual({
      standard: 3,
    });
  });

  it("changes nothing when the vote stays the same", () => {
    expect(moveTuningVote({ "drop-d": 4 }, "drop-d", "drop-d")).toEqual({ "drop-d": 4 });
  });
});

describe("song tuning for a player", () => {
  it("assumes no tuning when nobody picked one", () => {
    expect(getSharedSongTuning({})).toBeNull();
    expect(getEffectiveSongTuning({}, null)).toBeNull();
  });

  it("uses the shared tuning when the player set none", () => {
    expect(getEffectiveSongTuning({ tuning: "drop-d" }, { tuningId: null })).toBe("drop-d");
  });

  it("puts the player's own tuning first", () => {
    expect(getEffectiveSongTuning({ tuning: "drop-d" }, { tuningId: "drop-c" })).toBe("drop-c");
  });

  it("accepts guitar tunings only", () => {
    expect(isSongTuningId("seven-drop-a")).toBe(true);
    expect(isSongTuningId("bass-drop-d")).toBe(false);
  });

  it("marks seven-string tunings in the label", () => {
    expect(songTuningLabel("drop-d")).toBe("Drop D");
    expect(songTuningLabel("seven-standard")).toBe("Standard (7)");
  });
});
