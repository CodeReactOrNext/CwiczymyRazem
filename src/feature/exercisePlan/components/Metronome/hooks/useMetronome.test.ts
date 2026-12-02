// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { onOutputStalled, useNativeOutputDevice } from "hooks/useNativeOutputDevice";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scheduleClick } from "../utils/clickTones";
import { useMetronome } from "./useMetronome";

vi.mock("../utils/clickTones", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/clickTones")>();
  return { ...actual, scheduleClick: vi.fn(actual.scheduleClick) };
});

/**
 * These cover one failure mode with several ways in: the metronome starts, the
 * count-in paints its first number and then never moves again ("it hangs on 4",
 * reported on the desktop build). Everything the count-in does is driven by the
 * scheduler, so anything that leaves the scheduler undriven — a worklet module
 * that hasn't loaded yet, a context swapped mid-count-in, an output device that
 * renders nothing — freezes the session for good.
 */

// Deferred `addModule` promises, one per context — resolve to simulate the
// worklet landing, leave pending to simulate a Play that beat it to it.
let moduleLoads: Array<() => void> = [];
let createdContexts: FakeAudioContext[] = [];
let workletNodes: FakeAudioWorkletNode[] = [];
// When set, the context reports a clock that never moves (a device that cannot
// be opened) — see the dead-clock watchdog.
let frozenClock = false;

class FakeAudioParam {
  value = 0;
  setValueAtTime() { /* no-op */ }
  linearRampToValueAtTime() { /* no-op */ }
  exponentialRampToValueAtTime() { /* no-op */ }
}

class FakeAudioContext {
  state: AudioContextState = "running";
  destination = {} as AudioDestinationNode;
  sinkId = "";
  setSinkId = vi.fn(async (id: string) => { this.sinkId = id; });
  resume = vi.fn(async () => { this.state = "running"; });
  close = vi.fn(async () => { this.state = "closed"; });
  audioWorklet = { addModule: () => new Promise<void>((resolve) => { moduleLoads.push(resolve); }) };
  private readonly bornAt = Date.now();

  constructor() { createdContexts.push(this); }

  // Fake timers move Date.now(), so advancing them advances the audio clock too.
  get currentTime() { return frozenClock ? 0 : (Date.now() - this.bornAt) / 1000; }

  createOscillator() {
    return { type: "", frequency: { value: 0 }, connect() {}, start() {}, stop() {} };
  }

  createGain() {
    return { gain: new FakeAudioParam(), connect() {} };
  }
}

class FakeAudioWorkletNode {
  port = { postMessage: vi.fn(), onmessage: null as unknown };
  connect = vi.fn();
  disconnect = vi.fn();
  constructor() { workletNodes.push(this); }
}

const asContext = (ctx: FakeAudioContext) => ctx as unknown as AudioContext;

beforeEach(() => {
  vi.useFakeTimers();
  moduleLoads = [];
  createdContexts = [];
  workletNodes = [];
  frozenClock = false;
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  (globalThis as unknown as { AudioWorkletNode: unknown }).AudioWorkletNode = FakeAudioWorkletNode;
  URL.createObjectURL = vi.fn(() => "blob:metronome");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useMetronome count-in", () => {
  it("keeps counting when Play beats the AudioWorklet module to it", () => {
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));

    // The module load is still pending — nothing has registered the processor.
    act(() => { result.current.startMetronome(); });
    expect(result.current.countInRemaining).toBe(4);
    expect(workletNodes).toHaveLength(0);

    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.countInRemaining).toBe(3);

    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.countInRemaining).toBe(2);

    // …and the count-in still ends in playback rather than sitting there.
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current.countInRemaining).toBe(0);
    expect(result.current.startTime).not.toBeNull();
  });

  it("counts in with the exercise's subdivision, keeping the bar's length", () => {
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));
    act(() => { result.current.setSubdivision(2); });
    vi.mocked(scheduleClick).mockClear();

    act(() => { result.current.startMetronome(); });
    // Just short of bar 1 — every count-in click is queued, nothing of playback yet.
    act(() => { vi.advanceTimersByTime(3850); });

    const calls = vi.mocked(scheduleClick).mock.calls;
    const kinds = calls.map((call) => call[3]);
    expect(kinds).toEqual(["accent", "sub", "beat", "sub", "beat", "sub", "beat", "sub"]);
    // Eighths at 60 bpm: half a second apart, still four seconds for the whole bar.
    const times = calls.map((call) => call[2] - calls[0][2]);
    expect(times).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t) => expect.closeTo(t, 5)));
    expect(result.current.countInRemaining).toBe(1);

    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.countInRemaining).toBe(0);
    expect(result.current.startTime).not.toBeNull();
  });

  it("hands a running count-in over to the worklet once its module lands", async () => {
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));

    act(() => { result.current.startMetronome(); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.countInRemaining).toBe(3);

    await act(async () => { moduleLoads[0](); });

    expect(workletNodes).toHaveLength(1);
    expect(workletNodes[0].port.postMessage).toHaveBeenCalledWith({ type: "start" });
    // The fallback ticker must be gone, or both clocks would drive the
    // scheduler: this fake worklet never ticks, so nothing may advance now.
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current.countInRemaining).toBe(3);
  });

  it("carries the count-in onto a context adopted mid-count-in", () => {
    const external = new FakeAudioContext();
    const { result, rerender } = renderHook(
      ({ ctx }: { ctx: AudioContext | null }) => useMetronome({ initialBpm: 60, externalAudioContext: ctx }),
      { initialProps: { ctx: null as AudioContext | null } },
    );

    act(() => { result.current.startMetronome(); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.countInRemaining).toBe(3);

    // AlphaTab's player becomes ready mid-count-in and hands over its context.
    act(() => { rerender({ ctx: asContext(external) }); });

    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current.countInRemaining).toBe(0);
    expect(result.current.startTime).not.toBeNull();
  });

  it("falls back to the default output when the chosen device renders nothing", () => {
    frozenClock = true;
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));
    const ctx = createdContexts[0];
    ctx.sinkId = "interface-held-by-asio";

    act(() => { result.current.startMetronome(); });
    act(() => { vi.advanceTimersByTime(700); });

    expect(ctx.setSinkId).toHaveBeenCalledWith("");
  });

  it("tells the player when the default output stays silent too", async () => {
    frozenClock = true;
    const stalled = vi.fn();
    const unsubscribe = onOutputStalled(stalled);
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));
    createdContexts[0].sinkId = "interface-held-by-asio";

    act(() => { result.current.startMetronome(); });
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(stalled).not.toHaveBeenCalled();

    // ASIO4ALL holds the default device as well — the fallback changes nothing.
    act(() => { vi.advanceTimersByTime(700); });
    expect(stalled).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("moves to an output picked after the stall and carries on counting", async () => {
    frozenClock = true;
    const stalled = vi.fn();
    const unsubscribe = onOutputStalled(stalled);
    const { result } = renderHook(() => useMetronome({ initialBpm: 60 }));
    const picker = renderHook(() => useNativeOutputDevice());
    const ctx = createdContexts[0];
    ctx.sinkId = "interface-held-by-asio";

    act(() => { result.current.startMetronome(); });
    await act(async () => { vi.advanceTimersByTime(700); });
    act(() => { vi.advanceTimersByTime(700); });
    expect(stalled).toHaveBeenCalledTimes(1);

    frozenClock = false; // the laptop speakers are free
    await act(async () => { picker.result.current.select("laptop-speakers"); });
    expect(ctx.setSinkId).toHaveBeenLastCalledWith("laptop-speakers");

    act(() => { vi.advanceTimersByTime(4500); });
    expect(result.current.countInRemaining).toBe(0);
    expect(stalled).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
