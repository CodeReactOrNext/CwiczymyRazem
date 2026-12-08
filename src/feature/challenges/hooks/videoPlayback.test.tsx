// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { useStageModeStore } from "feature/exercisePlan/views/PracticeSession/stage/stageModeStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVideoTransport } from "./useVideoTransport";
import { useYouTubeBacking } from "./useYouTubeBacking";
import { useYouTubeStartHold } from "./useYouTubeStartHold";

const makePlayer = () => {
  const video = { state: 5, time: 0 };
  const iframe = { isConnected: true } as HTMLIFrameElement;
  return {
    video,
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
    getCurrentTime: () => video.time,
    getPlayerState: () => video.state,
    setPlaybackRate: vi.fn(),
    getIframe: () => iframe,
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  useStageModeStore.setState({ isVideoStarting: false });
});
afterEach(() => vi.useRealTimers());

describe("useYouTubeStartHold", () => {
  it("starts the run when the video moves, not while an ad plays first", async () => {
    const player = makePlayer();
    const { result } = renderHook(() => useYouTubeStartHold(player));
    const start = vi.fn();
    result.current.hold(start);
    expect(player.playVideo).toHaveBeenCalledOnce();

    player.video.state = -1;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(start).not.toHaveBeenCalled();
    expect(useStageModeStore.getState().isVideoStarting).toBe(true);

    // Playing, but standing still: not yet.
    player.video.state = 1;
    await vi.advanceTimersByTimeAsync(500);
    expect(start).not.toHaveBeenCalled();

    player.video.time = 0.3;
    await vi.advanceTimersByTimeAsync(500);
    expect(start).toHaveBeenCalledOnce();
    expect(result.current.isHolding()).toBe(false);
    expect(useStageModeStore.getState().isVideoStarting).toBe(false);

    // It has played once: the next start is instant.
    const again = vi.fn();
    result.current.hold(again);
    expect(again).toHaveBeenCalledOnce();
  });

  it("lets go when asked, and stops the video", async () => {
    const player = makePlayer();
    const { result } = renderHook(() => useYouTubeStartHold(player));
    const start = vi.fn();
    expect(result.current.cancel()).toBe(false);
    result.current.hold(start);
    expect(result.current.cancel()).toBe(true);
    expect(player.pauseVideo).toHaveBeenCalledOnce();

    player.video.state = 1;
    await vi.advanceTimersByTimeAsync(300);
    player.video.time = 1;
    await vi.advanceTimersByTimeAsync(300);
    expect(start).not.toHaveBeenCalled();
  });

  it("doesn't hold a run whose video isn't there", () => {
    const { result } = renderHook(() => useYouTubeStartHold(null));
    const start = vi.fn();
    result.current.hold(start);
    expect(start).toHaveBeenCalledOnce();
  });
});

describe("useVideoTransport", () => {
  const setup = (initial: { isRunning: boolean; canStart?: boolean; isHolding?: boolean }) => {
    const toggle = vi.fn();
    const player = makePlayer();
    const { result } = renderHook(() =>
      useVideoTransport({
        player,
        isRunning: initial.isRunning,
        canStart: initial.canStart ?? true,
        toggle,
        isHolding: () => initial.isHolding ?? false,
      }),
    );
    return { toggle, player, result };
  };

  it("pauses the run with the video, once it runs", () => {
    const running = setup({ isRunning: true });
    running.result.current.onVideoPaused();
    expect(running.toggle).toHaveBeenCalledOnce();
    const stopped = setup({ isRunning: false });
    stopped.result.current.onVideoPaused();
    expect(stopped.toggle).not.toHaveBeenCalled();
  });

  it("starts the run from the video's own play", () => {
    const { toggle, result } = setup({ isRunning: false });
    vi.advanceTimersByTime(1500);
    result.current.onVideoPlay();
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("takes a play right after a stop for an echo and stills the video", () => {
    const { toggle, player, result } = setup({ isRunning: false });
    vi.advanceTimersByTime(200);
    result.current.onVideoPlay();
    expect(toggle).not.toHaveBeenCalled();
    expect(player.pauseVideo).toHaveBeenCalledOnce();
  });

  it("leaves the session alone while it runs, waits for the video, or shows a result", () => {
    for (const state of [{ isRunning: true }, { isRunning: false, isHolding: true }, { isRunning: false, canStart: false }]) {
      const { toggle, player, result } = setup(state);
      vi.advanceTimersByTime(1500);
      result.current.onVideoPlay();
      expect(toggle).not.toHaveBeenCalled();
      expect(player.pauseVideo).not.toHaveBeenCalled();
    }
  });
});

describe("useYouTubeBacking and a pause on the video", () => {
  const setup = () => {
    const player = makePlayer();
    const onPaused = vi.fn();
    const startTime = Date.now();
    const tempoMap = createRecordingTempoMap({ anchors: [], offsetMs: 0, sourceBpm: 120 });
    const tempoRulerRef = { current: null };
    player.video.state = 1;
    // The video keeps the tab's time.
    player.getCurrentTime = () => (Date.now() - startTime) / 1000;
    renderHook(() =>
      useYouTubeBacking({
        player, isMetronomePlaying: true, countInRemaining: 0, isAudioPlaying: true,
        startTime, effectiveBpm: 120, tempoRulerRef, tempoMap, onPaused,
      }),
    );
    return { player, onPaused };
  };

  it("hands it to the session instead of playing on against the player", async () => {
    const { player, onPaused } = setup();
    await vi.advanceTimersByTimeAsync(1000);
    player.video.state = 2;
    await vi.advanceTimersByTimeAsync(600);
    expect(onPaused).toHaveBeenCalled();
    expect(player.playVideo).not.toHaveBeenCalled();
  });

  it("doesn't take the blink of a click on the progress bar for one", async () => {
    const { player, onPaused } = setup();
    await vi.advanceTimersByTimeAsync(1000);
    player.video.state = 2;
    await vi.advanceTimersByTimeAsync(250);
    player.video.state = 1;
    await vi.advanceTimersByTimeAsync(1000);
    expect(onPaused).not.toHaveBeenCalled();
  });

  it("leaves an ad in the middle of the video alone", async () => {
    const { player, onPaused } = setup();
    await vi.advanceTimersByTimeAsync(1000);
    player.video.state = -1;
    await vi.advanceTimersByTimeAsync(5000);
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(onPaused).not.toHaveBeenCalled();
  });
});
