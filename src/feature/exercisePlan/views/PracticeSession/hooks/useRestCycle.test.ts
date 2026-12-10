// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import useTimer from "hooks/useTimer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRestCycle } from "./useRestCycle";

const setup = (durationSeconds = 180) =>
  renderHook(
    ({ setting, exerciseId }: { setting: { playSeconds: number; restSeconds: number } | null; exerciseId: string }) => {
      const timer = useTimer();
      const rest = useRestCycle({
        setting, exerciseId, durationSeconds, timer,
        isPlaying: timer.timerEnabled,
        onRest: timer.stopTimer,
        onResume: () => timer.startTimer(),
      });
      return { timer, rest };
    },
    { initialProps: { setting: { playSeconds: 60, restSeconds: 30 } as { playSeconds: number; restSeconds: number } | null, exerciseId: "a" } },
  );

const pass = (seconds: number) => act(() => { vi.advanceTimersByTime(seconds * 1000); });

describe("useRestCycle", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("stops the run after a round and carries on after the rest", () => {
    const { result } = setup();
    act(() => result.current.timer.startTimer());
    pass(59);
    expect(result.current.rest.endsAt).toBeNull();
    pass(2);
    expect(result.current.rest.endsAt).not.toBeNull();
    expect(result.current.timer.timerEnabled).toBe(false);
    expect(result.current.rest.nextRound).toBe(2);
    expect(result.current.rest.rounds).toBe(3);

    // The exercise's clock stands through the rest.
    const held = result.current.timer.getTime();
    pass(20);
    expect(result.current.timer.getTime()).toBe(held);
    pass(11);
    expect(result.current.rest.endsAt).toBeNull();
    expect(result.current.timer.timerEnabled).toBe(true);
  });

  it("takes no rest before the end", () => {
    const { result } = setup();
    act(() => result.current.timer.startTimer());
    pass(61); pass(30); pass(61); pass(30);
    expect(result.current.rest.restAt).toBeNull();
    pass(50);
    expect(result.current.timer.timerEnabled).toBe(true);
    expect(result.current.rest.endsAt).toBeNull();
  });

  it("ends the rest when the player starts by hand", () => {
    const { result } = setup();
    act(() => result.current.timer.startTimer());
    pass(61);
    act(() => result.current.timer.startTimer());
    expect(result.current.rest.endsAt).toBeNull();
    // The rest's own end must not touch the run any more.
    pass(40);
    expect(result.current.timer.timerEnabled).toBe(true);
    expect(result.current.rest.restAt).toBe(120);
  });

  it("waits for the bar line when the session gives one", () => {
    const { result } = setup();
    let reached = false;
    act(() => result.current.timer.startTimer());
    act(() => { result.current.rest.barLineRef.current = () => reached; });
    pass(62);
    expect(result.current.rest.endsAt).toBeNull();
    reached = true;
    pass(1);
    expect(result.current.rest.endsAt).not.toBeNull();
  });

  it("drops the rest with the exercise, and starts counting over", () => {
    const { result, rerender } = setup();
    act(() => result.current.timer.startTimer());
    pass(61);
    act(() => result.current.timer.restartTime());
    rerender({ setting: { playSeconds: 60, restSeconds: 30 }, exerciseId: "b" });
    expect(result.current.rest.endsAt).toBeNull();
    pass(40);
    expect(result.current.timer.timerEnabled).toBe(false);
    act(() => result.current.timer.startTimer());
    expect(result.current.rest.restAt).toBe(60);
  });

  it("does nothing without rests", () => {
    const { result, rerender } = setup();
    rerender({ setting: null, exerciseId: "a" });
    act(() => result.current.timer.startTimer());
    pass(70);
    expect(result.current.timer.timerEnabled).toBe(true);
  });
});
