import type { ChallengePlayAlong } from "feature/challenges/types/challenge.types";
import type { TabTimeline } from "feature/tabSync/utils/tabTimeline";
import { describe, expect, it } from "vitest";

import { openVideoSync } from "./challengeSyncDraft";

const playAlong: ChallengePlayAlong = {
  youtubeId: "jNMFpq55Q08",
  tabUrl: "https://tabs.ultimate-guitar.com/tab/incubus/drive-guitar-pro-221684",
  trackIndex: 0,
  trackName: "Guitar",
  fingerprint: "eb47fb38178574c6",
  barCount: 2,
  offsetMs: 0,
  bpm: 120,
  durationSec: 4,
  updatedAt: 1000,
};
const timeline: TabTimeline = {
  bars: [
    { startBeat: 0, beats: 4, ratio: 1 },
    { startBeat: 4, beats: 4, ratio: 1 },
  ],
  totalBeats: 8,
  tempo: 120,
  parts: [],
  checkpoints: [[], []],
};
const mine = { state: { offsetSec: 5, bpm: 118, anchors: [{ beat: 4, sec: 7 }] }, placed: [0, 4] };

describe("openVideoSync", () => {
  it("starts a song nobody synced with nothing placed", () => {
    expect(openVideoSync(playAlong, timeline, null)).toEqual({
      state: { offsetSec: 0, bpm: 120, anchors: [] },
      placed: [],
      isFresh: true,
    });
  });

  it("keeps a start tapped in Links as bar 1's place", () => {
    const { state, placed, isFresh } = openVideoSync({ ...playAlong, offsetMs: 2500 }, timeline, null);
    expect({ offsetSec: state.offsetSec, placed, isFresh }).toEqual({ offsetSec: 2.5, placed: [0], isFresh: false });
  });

  it("goes on from the bars placed here last time", () => {
    expect(openVideoSync(playAlong, timeline, { ...mine, savedAt: 2000 })).toEqual(mine);
  });

  it("takes the song's own sync when it was saved later", () => {
    const synced = { ...playAlong, offsetMs: 3000, tempoAnchors: [{ beat: 4, sec: 5.1 }] };
    expect(openVideoSync(synced, timeline, { ...mine, savedAt: 500 })).toEqual({
      state: { offsetSec: 3, bpm: 120, anchors: [{ beat: 4, sec: 5.1 }] },
      placed: [0, 4],
    });
  });

  it("ignores a broken draft", () => {
    expect(openVideoSync(playAlong, timeline, { savedAt: 2000, placed: "x" }).placed).toEqual([]);
  });
});
