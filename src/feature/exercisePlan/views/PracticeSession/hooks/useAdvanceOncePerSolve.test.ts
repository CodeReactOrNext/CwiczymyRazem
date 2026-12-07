// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useAdvanceOncePerSolve } from "./useAdvanceOncePerSolve";

describe("useAdvanceOncePerSolve", () => {
  it("moves a solved round on once, however many panels ask", () => {
    const advance = vi.fn();
    const { result } = renderHook(({ solved }) => useAdvanceOncePerSolve(solved, advance), {
      initialProps: { solved: true },
    });

    result.current();
    result.current();
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it("opens again once the next round is on the board, and moves that one on too", () => {
    const advance = vi.fn();
    const { result, rerender } = renderHook(({ solved }) => useAdvanceOncePerSolve(solved, advance), {
      initialProps: { solved: true },
    });
    result.current();

    // The next target renders while the board still shows the old, solved one.
    rerender({ solved: true });
    result.current();
    expect(advance).toHaveBeenCalledTimes(1);

    rerender({ solved: false });
    rerender({ solved: true });
    result.current();
    expect(advance).toHaveBeenCalledTimes(2);
  });

  it("ignores an ask while the round isn't solved", () => {
    const advance = vi.fn();
    const { result, rerender } = renderHook(({ solved }) => useAdvanceOncePerSolve(solved, advance), {
      initialProps: { solved: false },
    });
    result.current();
    expect(advance).not.toHaveBeenCalled();

    rerender({ solved: true });
    result.current();
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it("calls the latest advance", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(({ advance }) => useAdvanceOncePerSolve(true, advance), {
      initialProps: { advance: first },
    });
    rerender({ advance: second });
    result.current();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
