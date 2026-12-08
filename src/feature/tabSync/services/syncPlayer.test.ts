import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("hooks/useNativeOutputDevice", () => ({
  readPersistedOutputDeviceId: () => null,
}));
vi.mock("utils/applyAudioSinkId", () => ({ applySinkId: async () => {} }));

import { SyncPlayer, type SyncVideo, videoCorrection } from "./syncPlayer";

describe("videoCorrection", () => {
  it("leaves readings that only shake alone", () => {
    expect(videoCorrection([0.01, -0.01, 0.012, 0, 0.008])).toBe(0);
    expect(videoCorrection([0.05, 0.05])).toBe(0);
  });

  it("follows a steady drift, not one late reading", () => {
    expect(videoCorrection([0.03, 0.031, 0.029, 0.03, 0.4])).toBeCloseTo(0.031);
    expect(videoCorrection([0, 0.001, 0.4, 0.002, 0])).toBe(0);
  });

  it("jumps at once when the video stalled", () => {
    expect(videoCorrection([0, -0.6, -0.62])).toBe(-0.62);
  });
});

/** Audio and video clocks driven by the fake timers, the video a little late to start. */
describe("SyncPlayer.playVideo", () => {
  const now = () => Date.now() / 1000;
  let videoFrom: { sec: number; at: number } | null = null;
  let paused = true;
  const START_DELAY = 0.3;

  const video: SyncVideo = {
    start: (sec) => {
      videoFrom = { sec, at: now() + START_DELAY };
      paused = false;
    },
    pause: () => {
      paused = true;
    },
    setVolume: () => {},
    read: async () =>
      videoFrom && {
        sec: videoFrom.sec + Math.max(0, now() - videoFrom.at),
        state: paused ? "paused" : "playing",
      },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const param = { value: 0 };
    const node = () => ({
      connect: (next: unknown) => next,
      gain: { ...param },
      frequency: { ...param },
      type: "",
    });
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        get currentTime() {
          return now();
        }
        createGain = node;
        createBiquadFilter = node;
        close = async () => {};
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const options = { fromSec: 10, rate: 1, shiftSec: 2, durationSec: 200 };

  it("holds the playhead until the picture moves, then stays on the video", async () => {
    const player = new SyncPlayer(null);
    player.playVideo(
      video,
      options,
      () => [],
      () => {},
    );
    await vi.advanceTimersByTimeAsync(250);
    expect(player.position(0)).toBe(10);
    await vi.advanceTimersByTimeAsync(1750);
    // 2 s in, 0.3 s of it spent starting; the 2 s shift is the video's, not the lane's.
    expect(player.position(0)).toBeCloseTo(11.7, 2);
  });

  it("catches up with a video that stalled", async () => {
    const player = new SyncPlayer(null);
    player.playVideo(
      video,
      options,
      () => [],
      () => {},
    );
    await vi.advanceTimersByTimeAsync(1000);
    if (videoFrom) videoFrom.at += 0.5;
    await vi.advanceTimersByTimeAsync(1000);
    expect(player.position(0)).toBeCloseTo(11.2, 2);
  });

  it("stops with the video, and drops readings from before a stop", async () => {
    const player = new SyncPlayer(null);
    const stalled = vi.fn();
    player.onStalled = stalled;
    player.playVideo(
      video,
      options,
      () => [],
      () => {},
    );
    await vi.advanceTimersByTimeAsync(1000);
    paused = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(stalled).toHaveBeenCalledOnce();
    expect(player.playing).toBe(false);

    player.playVideo(
      video,
      options,
      () => [],
      () => {},
    );
    player.stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(paused).toBe(true);
    expect(player.playing).toBe(false);
  });
});
