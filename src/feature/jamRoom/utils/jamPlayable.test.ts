import { describe, expect, it } from "vitest";

import type { JamTrack } from "../types/jam.types";
import { isPlayableHere } from "./jamPlayable";

const base: JamTrack = { id: "jt_1", name: "Blues", source: "generate", bars: ["A7"], done: [], createdAt: 1 };

describe("isPlayableHere", () => {
  it("plays a band with chords anywhere", () => {
    expect(isPlayableHere(base, false)).toBe(true);
    expect(isPlayableHere({ ...base, bars: [] }, true)).toBe(false);
  });

  it("plays a video that has an id", () => {
    expect(isPlayableHere({ ...base, source: "youtube", bars: [], youtubeId: "abc" }, false)).toBe(true);
    expect(isPlayableHere({ ...base, source: "youtube", bars: [] }, false)).toBe(false);
  });

  it("plays a file only in the desktop app", () => {
    const file: JamTrack = { ...base, source: "file", bars: [], fileName: "take.mp3" };
    expect(isPlayableHere(file, true)).toBe(true);
    expect(isPlayableHere(file, false)).toBe(false);
  });
});
