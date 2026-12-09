import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { describe, expect, it } from "vitest";

import {
  isYouTubePlayerAlive,
  readFromYouTube,
  sendToYouTube,
  YOUTUBE_RESUME_LEAD_SEC,
  youtubeCountInPlan,
  youtubeNeedsSeek,
} from "./useYouTubeBacking";

describe("youtubeNeedsSeek", () => {
  it("waits for a few readings before judging", () => {
    expect(youtubeNeedsSeek([0.5, 0.5], 10_000)).toBe(false);
  });

  it("seeks when the typical drift is past the threshold", () => {
    expect(youtubeNeedsSeek([0.2, 0.25, 0.3], 10_000)).toBe(true);
    expect(youtubeNeedsSeek([-0.2, -0.25, -0.3], 10_000)).toBe(true);
  });

  it("ignores one late reading among good ones", () => {
    expect(youtubeNeedsSeek([0.01, 0.9, 0.02], 10_000)).toBe(false);
  });

  it("never seeks again while the last seek settles", () => {
    expect(youtubeNeedsSeek([0.3, 0.3, 0.3], 500)).toBe(false);
  });
});

describe("youtubeCountInPlan", () => {
  // Beat 0 of the tab sits 2 s into the video, which runs at 120 BPM.
  const tempoMap = createRecordingTempoMap({ anchors: [], offsetMs: 2000, sourceBpm: 120 });

  it("from the top, plays the intro through the count-in so beat 0 meets the first click", () => {
    const plan = youtubeCountInPlan(tempoMap, 0, 4, 120);
    expect(plan.seekToSec).toBeCloseTo(0);
    expect(plan.playAfterSec).toBeCloseTo(0);
  });

  it("from the top, waits at 0 when the count-in is longer than the intro", () => {
    const plan = youtubeCountInPlan(tempoMap, 0, 8, 120);
    expect(plan.seekToSec).toBeCloseTo(0);
    expect(plan.playAfterSec).toBeCloseTo(2);
  });

  it("mid-song, waits on the resume point until the count-in is nearly over", () => {
    // Beat 8 is 4 s after beat 0 → 6 s into the video; the count-in lasts 2 s.
    const plan = youtubeCountInPlan(tempoMap, 8, 4, 120);
    expect(plan.seekToSec).toBeCloseTo(6 - YOUTUBE_RESUME_LEAD_SEC);
    expect(plan.playAfterSec).toBeCloseTo(2 - YOUTUBE_RESUME_LEAD_SEC);
  });

  it("mid-song, before the video's 0:00, waits at 0 for as long as it takes", () => {
    // Offset -3 s: beat 2 sits 2 s before the video starts.
    const early = createRecordingTempoMap({ anchors: [], offsetMs: -3000, sourceBpm: 120 });
    const plan = youtubeCountInPlan(early, 2, 4, 120);
    expect(plan.seekToSec).toBe(0);
    expect(plan.playAfterSec).toBeCloseTo(4);
  });
});

describe("talking to a destroyed player", () => {
  const destroyed = {
    playVideo: () => {
      throw new TypeError("Cannot read properties of null (reading 'src')");
    },
    pauseVideo: () => undefined,
    seekTo: () => undefined,
    getCurrentTime: () => 12,
    getPlayerState: () => 1,
    setPlaybackRate: () => undefined,
    getIframe: () => null,
  };

  it("is not alive once its iframe is gone", () => {
    expect(isYouTubePlayerAlive(destroyed)).toBe(false);
    expect(isYouTubePlayerAlive(null)).toBe(false);
  });

  it("skips commands and reads instead of throwing", async () => {
    expect(() => sendToYouTube(destroyed, (player) => player.playVideo())).not.toThrow();
    await expect(readFromYouTube(destroyed, (player) => player.getCurrentTime())).resolves.toBeNull();
  });

  it("swallows a failure on a live player too", async () => {
    // An iframe still in the page; .ts tests run without a DOM.
    const iframe = { isConnected: true } as HTMLIFrameElement;
    const flaky = { ...destroyed, getIframe: () => iframe };
    expect(isYouTubePlayerAlive(flaky)).toBe(true);
    expect(() => sendToYouTube(flaky, (player) => player.playVideo())).not.toThrow();
    await expect(readFromYouTube(flaky, (player) => player.getCurrentTime())).resolves.toBe(12);
  });
});
