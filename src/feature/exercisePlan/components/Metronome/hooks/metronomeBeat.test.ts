// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMetronomeBeat, useMetronomeBeat } from "./metronomeBeat";

describe("metronomeBeat", () => {
  it("tells its listeners about a new entry, and only a new one", () => {
    const beat = createMetronomeBeat();
    const listener = vi.fn();
    const unsubscribe = beat.subscribe(listener);

    beat.set(2);
    beat.set(2);
    expect(beat.get()).toBe(2);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    beat.set(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("re-renders only the component that reads it", () => {
    const beat = createMetronomeBeat();
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useMetronomeBeat(beat);
    });
    expect(result.current).toBe(0);

    act(() => beat.set(1));
    expect(result.current).toBe(1);
    expect(renders).toBe(2);
  });

  it("reads 0 without a metronome", () => {
    expect(renderHook(() => useMetronomeBeat(undefined)).result.current).toBe(0);
  });
});
