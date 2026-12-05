// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as NoteMatchingModule from "../contexts/NoteMatchingContext";
import type { ClickHuntState } from "../hooks/useClickHunt";
import type { HuntRoundEnd } from "../hooks/useNoteHuntRotation";
import { ClickHuntPanel } from "./ClickHuntPanel";

// C in frets 0–5: A string 3rd fret, B string 1st, G string 5th.
const C_POSITIONS = [
  { string: 5, fret: 3 },
  { string: 2, fret: 1 },
  { string: 3, fret: 5 },
];

const clickHuntState = (foundKeys: string[]): ClickHuntState => ({
  targetPositions: C_POSITIONS,
  foundKeys,
  lastClick: null,
  hitId: 0,
  gameState: { score: 0, combo: foundKeys.length, multiplier: 1 },
  accuracy: 0,
  maxPossibleScore: 0,
  maxCombo: 0,
  mistakeCount: 0,
});

const session = vi.hoisted(() => ({
  clickHunt: null as ClickHuntState | null,
  roundEnd: null as HuntRoundEnd | null,
  registerFretClick: (() => {}) as (string: number, fret: number) => void,
}));

vi.mock("../contexts/NoteMatchingContext", async (importOriginal) => {
  const actual = await importOriginal<typeof NoteMatchingModule>();
  return {
    ...actual,
    useNoteMatchingContext: () => ({
      ...actual.useNoteMatchingContext(),
      clickHunt: session.clickHunt,
      huntTarget: "C",
      noteHuntSecondsLeft: session.roundEnd ? 0 : 10,
      noteHuntSecondsTotal: 10,
      noteHuntRoundEnd: session.roundEnd,
      registerFretClick: session.registerFretClick,
    }),
  };
});

// The panel's own bubble; the screen-reader line under it carries the same words.
const SCAN_HINT = "Check every string, top to bottom.";

const renderPanel = () =>
  render(
    <ClickHuntPanel
      targetNote='C'
      description='Click every C (frets 0-5)'
      startFret={0}
      endFret={5}
      isPlaying
      onStart={() => {}}
      isExamMode
    />,
  );

beforeEach(() => {
  session.clickHunt = clickHuntState(["5-3"]);
  session.roundEnd = null;
  session.registerFretClick = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ClickHuntPanel", () => {
  // Reported on Discord: the hint popping in pushed the neck down mid-aim.
  it("holds the hint's room before it shows, so it comes up in place", () => {
    vi.useFakeTimers();
    renderPanel();
    const hint = screen.getByText(SCAN_HINT, { selector: "span" });
    expect(hint.className).toContain("invisible");

    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByText(SCAN_HINT, { selector: "span" })).toBe(hint);
    expect(hint.className).not.toContain("invisible");
  });

  it("shows the missed cells and takes no clicks once an exam round runs out", () => {
    session.roundEnd = { kind: "timeUp", seconds: 10 };
    const { container } = renderPanel();

    expect(screen.getByText("1 of 3 found")).toBeDefined();
    // The two cells nobody found carry the note's name on the neck.
    const onNeck = screen
      .getAllByText("C")
      .filter((label) => label.closest("svg"));
    expect(onNeck).toHaveLength(2);
    expect(container.querySelectorAll("rect.cursor-pointer")).toHaveLength(0);
    expect(
      screen.getByText(SCAN_HINT, { selector: "span" }).className,
    ).toContain("invisible");
  });

  it("keeps the board answerable while the round is on", () => {
    const { container } = renderPanel();
    expect(
      container.querySelectorAll("rect.cursor-pointer").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("C").filter((label) => label.closest("svg")),
    ).toHaveLength(0);
  });
});
