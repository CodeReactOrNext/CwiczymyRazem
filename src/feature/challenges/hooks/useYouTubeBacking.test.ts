import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { describe, expect, it } from "vitest";

import {
  isYouTubePlayerAlive,
  readFromYouTube,
  sendToYouTube,
  youtubeCountInStart,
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

describe("youtubeCountInStart", () => {
  // Beat 0 of the tab sits 2 s into the video, which runs at 120 BPM.
  const tempoMap = createRecordingTempoMap({ anchors: [], offsetMs: 2000, sourceBpm: 120 });

  it("starts the video one count-in early, so beat 0 meets the first click", () => {
    expect(youtubeCountInStart(tempoMap, 0, 4, 120)).toBeCloseTo(0);
  });

  it("starts from the resume point mid-song", () => {
    // Beat 8 is 4 s after beat 0 → 6 s into the video, minus a 2 s count-in.
    expect(youtubeCountInStart(tempoMap, 8, 4, 120)).toBeCloseTo(4);
  });

  it("goes negative when the count-in is longer than the intro", () => {
    expect(youtubeCountInStart(tempoMap, 0, 8, 120)).toBeCloseTo(-2);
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
