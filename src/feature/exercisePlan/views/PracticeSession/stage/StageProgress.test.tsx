// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StageProgress } from "./StageProgress";

describe("StageProgress", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("follows playback, wrapping and paused seeks without leaving a timer", () => {
    vi.useFakeTimers();
    const beatRef = { current: 48 };
    const props = {
      beatRef,
      tempoMap: [],
      totalBeats: 192,
      restingBeat: 0,
      bpm: 120,
    };
    const view = render(<StageProgress {...props} playing />);
    expect(view.getByText("1:36")).toBeTruthy();
    expect(view.getByText("0:24")).toBeTruthy();
    beatRef.current = 0;
    vi.advanceTimersByTime(100);
    expect(view.getByText("0:00")).toBeTruthy();

    view.rerender(
      <StageProgress {...props} playing={false} restingBeat={132} />,
    );
    expect(view.getByText("1:06")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
    view.unmount();
  });

  it("uses elapsed time when the second half plays at half tempo", () => {
    const view = render(
      <StageProgress
        beatRef={{ current: 0 }}
        tempoMap={[{ beatPos: 4, ratio: 0.5 }]}
        totalBeats={8}
        restingBeat={6}
        bpm={60}
        playing={false}
      />,
    );
    expect(view.getByText("0:08")).toBeTruthy();
    expect(view.getByText("0:12")).toBeTruthy();
  });

  it("hides the clock until there is music to play", () => {
    const view = render(
      <StageProgress
        beatRef={{ current: 0 }}
        tempoMap={[]}
        totalBeats={0}
        restingBeat={0}
        bpm={120}
        playing={false}
      />,
    );
    expect(view.container.childElementCount).toBe(0);
  });
});
