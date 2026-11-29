// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BackingTrackAssignment } from "../types/backingTrack.types";
import { useBackingTrackSession } from "./useBackingTrackSession";

const baseOptions = {
  keys: ["tab_file-1", "song-1"],
  gpTempo: 96,
  isPlaying: false,
  startTime: null,
  scoreClockRef: { current: null },
  effectiveBpm: 96,
};

const assignment = (
  patch: Partial<BackingTrackAssignment> = {},
): BackingTrackAssignment => ({
  stems: [{ trackId: "rec-1", volume: 1, muted: false, offsetMs: 0 }],
  offsetMs: 1500,
  sourceBpm: 96,
  tempoAnchors: [{ beat: 64, sec: 41 }],
  volume: 0.8,
  muted: false,
  ...patch,
});

function installBridge(store: Record<string, BackingTrackAssignment>) {
  const saveAssignment = vi.fn(
    async (key: string, patch: Partial<BackingTrackAssignment>) => ({
      ...store[key],
      ...patch,
    }),
  );
  (window as { backingTracks?: unknown }).backingTracks = {
    isAvailable: true,
    getAssignment: vi.fn(async (key: string) => store[key] ?? null),
    saveAssignment,
    readTrack: vi.fn(async () => null),
  };
  return { saveAssignment };
}

afterEach(() => {
  delete (window as { backingTracks?: unknown }).backingTracks;
  vi.useRealTimers();
});

describe("useBackingTrackSession", () => {
  it("has nothing to play in the browser, where recordings don't exist", () => {
    const { result } = renderHook(() => useBackingTrackSession(baseOptions));
    expect(result.current.enabled).toBe(false);
    expect(result.current.stems).toEqual([]);
    expect(result.current.alignment.sourceBpm).toBe(96);
  });

  it("plays the tab's own recording before a song's old one", async () => {
    installBridge({
      "tab_file-1": assignment({ offsetMs: 1500 }),
      "song-1": assignment({ offsetMs: 900 }),
    });
    const { result } = renderHook(() => useBackingTrackSession(baseOptions));
    await waitFor(() => expect(result.current.stems).toHaveLength(1));
    expect(result.current.alignment.offsetMs).toBe(1500);
    expect(result.current.tempoMap.isConstant).toBe(false);
  });

  it("falls back to the song's recording when the tab has none yet", async () => {
    installBridge({ "song-1": assignment({ offsetMs: 900 }) });
    const { result } = renderHook(() => useBackingTrackSession(baseOptions));
    await waitFor(() => expect(result.current.stems).toHaveLength(1));
    expect(result.current.alignment.offsetMs).toBe(900);
  });

  it("stays idle with no keys", () => {
    installBridge({ "tab_file-1": assignment() });
    const { result } = renderHook(() =>
      useBackingTrackSession({ ...baseOptions, keys: [] }),
    );
    expect(result.current.enabled).toBe(false);
  });

  it("saves a nudge under the key the recording came from", async () => {
    const { saveAssignment } = installBridge({
      "song-1": assignment({ offsetMs: 900 }),
    });
    const { result } = renderHook(() => useBackingTrackSession(baseOptions));
    await waitFor(() => expect(result.current.stems).toHaveLength(1));
    vi.useFakeTimers();
    act(() => result.current.setAlignment({ volume: 0.4 }));
    expect(result.current.alignment.volume).toBe(0.4);
    act(() => vi.advanceTimersByTime(500));
    expect(saveAssignment).toHaveBeenCalledWith("song-1", { volume: 0.4 });
  });
});
