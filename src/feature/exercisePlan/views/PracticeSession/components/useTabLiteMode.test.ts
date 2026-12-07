// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOUCH_PRIMARY_QUERY, useTablatureSettings } from "./tablatureSettings";
import { useTabLiteMode } from "./useTabLiteMode";

function mockPointer(coarse: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query === TOUCH_PRIMARY_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("useTabLiteMode", () => {
  beforeEach(() => {
    useTablatureSettings.getState().reset();
    useTablatureSettings.getState().set("slowBoardSeen", true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useTablatureSettings.getState().reset();
  });

  it("goes lite on a tablet's desktop board once it was caught lagging", () => {
    mockPointer(true);
    expect(renderHook(() => useTabLiteMode(false)).result.current).toBe(true);
  });

  it("leaves a computer's desktop board alone on auto", () => {
    mockPointer(false);
    expect(renderHook(() => useTabLiteMode(false)).result.current).toBe(false);
  });

  it("still follows the player's own choice on a tablet", () => {
    mockPointer(true);
    useTablatureSettings.getState().set("performanceMode", "full");
    expect(renderHook(() => useTabLiteMode(false)).result.current).toBe(false);
  });
});
