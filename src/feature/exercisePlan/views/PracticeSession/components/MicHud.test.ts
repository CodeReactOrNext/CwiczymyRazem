// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useMultiplierRose } from "./MicHud";

afterEach(cleanup);

describe("useMultiplierRose", () => {
  it("counts the first value as a climb, so the number pops in", () => {
    const { result } = renderHook(() => useMultiplierRose(1));

    expect(result.current).toBe(true);
  });

  it("is true while climbing and false once a miss drops it back", () => {
    const { result, rerender } = renderHook(({ m }) => useMultiplierRose(m), {
      initialProps: { m: 1 },
    });

    rerender({ m: 2 });
    expect(result.current).toBe(true);
    rerender({ m: 3 });
    expect(result.current).toBe(true);

    rerender({ m: 1 });
    expect(result.current).toBe(false);
  });

  it("keeps its answer while the multiplier stays put", () => {
    const { result, rerender } = renderHook(({ m }) => useMultiplierRose(m), {
      initialProps: { m: 4 },
    });

    rerender({ m: 1 });
    rerender({ m: 1 });
    expect(result.current).toBe(false);

    rerender({ m: 2 });
    rerender({ m: 2 });
    expect(result.current).toBe(true);
  });
});
