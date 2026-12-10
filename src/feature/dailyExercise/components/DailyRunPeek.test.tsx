// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "assets/components/ui/tooltip";
import { RankRow } from "feature/leadboard/components/RankRow";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { DailyRunPeek } from "./DailyRunPeek";

vi.mock("next/dynamic", () => ({ default: () => () => <p>the run</p> }));
vi.mock("hooks/useMediaQuery", () => ({ useIsCompactViewport: () => false }));
vi.mock("components/UI/Avatar", () => ({ default: () => <span /> }));

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // jsdom has no PointerEvent, and with it no pointerType.
  globalThis.PointerEvent = class extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "";
    }
  } as typeof PointerEvent;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const entry = { userId: "cookie", displayName: "Cookie", avatar: "", lvl: 1, score: 900, accuracy: 98, updatedAt: 1, hasRun: true };

const renderRow = () =>
  render(
    <TooltipProvider>
      <ol>
        <DailyRunPeek dayKey='2026-12-10' entry={entry}>
          <RankRow place={1} nick='Cookie' profileId='cookie' isCurrentUser={false} score={<button>900</button>} />
        </DailyRunPeek>
      </ol>
    </TooltipProvider>,
  );

const tap = (element: Element) => {
  fireEvent.pointerEnter(element, { pointerType: "touch" });
  fireEvent.pointerDown(element, { pointerType: "touch" });
  fireEvent.pointerUp(element, { pointerType: "touch" });
  fireEvent.click(element, { detail: 1 });
};

describe("DailyRunPeek", () => {
  it("opens the run in a sheet on a tap", () => {
    renderRow();
    expect(screen.queryByText("the run")).toBeNull();

    tap(screen.getByText("900"));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getAllByText("the run")).toHaveLength(1);
  });

  it("leaves a tap on the name to the profile link", () => {
    renderRow();
    tap(screen.getByText("Cookie"));
    expect(screen.queryByText("the run")).toBeNull();
  });

  it("opens over the board once the mouse has rested on the row", () => {
    vi.useFakeTimers();
    renderRow();
    const row = screen.getByRole("listitem");

    fireEvent.pointerEnter(row, { pointerType: "mouse" });
    fireEvent.pointerMove(row, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByText("the run")).toBeNull();

    act(() => void vi.advanceTimersByTime(150));
    expect(screen.getAllByText("the run")).toHaveLength(1);
  });

  it("opens the run at once for a mouse click", () => {
    renderRow();
    const score = screen.getByText("900");
    fireEvent.pointerEnter(screen.getByRole("listitem"), { pointerType: "mouse" });
    fireEvent.pointerDown(score, { pointerType: "mouse" });
    fireEvent.click(score, { detail: 1 });

    expect(screen.getAllByText("the run")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
