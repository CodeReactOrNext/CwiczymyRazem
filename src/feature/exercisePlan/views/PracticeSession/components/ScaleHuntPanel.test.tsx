// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useScaleHuntStore } from "feature/exercisePlan/data/exerises/scaleHunt/scaleHuntStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ScaleHuntPanel } from "./ScaleHuntPanel";

// No audio in jsdom; the panel only has to ask for it.
vi.mock("feature/exercisePlan/hooks/useTablatureAudio/notePreview", () => ({
  playGuitarNotePreview: vi.fn(),
  preloadGuitarNotePreview: vi.fn(),
}));

// Rendered without a NoteMatchingProvider, like the other hunt panels: the
// context defaults stand in for a session with the mic off.
const renderPanel = (input: "click" | "mic" = "click", isPlaying = true) =>
  render(<ScaleHuntPanel input={input} isPlaying={isPlaying} onStart={() => {}} isMicEnabled={false} />);

/** The neck's answerable cells, string 1 (high e) first, then fret by fret.
 *  A minor pentatonic Box 1 spans frets 5–8, four cells a string. */
const cell = (string: number, fret: number) => {
  const cells = Array.from(document.querySelectorAll("svg rect.cursor-pointer"));
  return cells[(string - 1) * 4 + (fret - 5)];
};

beforeEach(() => {
  useScaleHuntStore.setState({ scale: "minor_pentatonic", root: "A", box: 1, order: "any", hints: "all" });
});
afterEach(cleanup);

describe("ScaleHuntPanel", () => {
  it("opens on the whole box to learn", () => {
    renderPanel();
    expect(screen.getByText("A minor pentatonic · Box 1")).toBeDefined();
    expect(screen.getByText("Learn the box")).toBeDefined();
    expect(screen.getByText("12 notes. The roots are A.")).toBeDefined();
    expect(screen.getByRole("button", { name: /hear the box/i })).toBeDefined();
  });

  it("counts the finds and names a spot outside the box", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /practise/i }));
    expect(screen.getByText("Find all 12 notes")).toBeDefined();
    expect(screen.getByText("0/12")).toBeDefined();

    fireEvent.click(cell(6, 5));
    expect(screen.getByText("1/12")).toBeDefined();

    fireEvent.click(cell(6, 6));
    expect(screen.getByText("A# is not in this box.")).toBeDefined();
    expect(screen.getByText("✕ 1")).toBeDefined();
  });

  it("holds an ordered run to its order without calling it a mistake", () => {
    useScaleHuntStore.setState({ order: "up" });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /practise/i }));
    expect(screen.getByText("Start on the thick E string.")).toBeDefined();

    fireEvent.click(cell(6, 8));
    expect(screen.getByText("Not yet. A lower note first.")).toBeDefined();
    expect(screen.getByText("✕ 0")).toBeDefined();
  });

  it("lets the hints go from the row under the neck", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /practise/i }));
    expect(screen.getByText("Finds pay 20%")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "No hints" }));
    expect(useScaleHuntStore.getState().hints).toBe("none");
    expect(screen.queryByText(/finds pay/i)).toBeNull();
  });

  it("starts a picked box on its learn view", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /practise/i }));
    fireEvent.click(screen.getByRole("button", { name: "Box 2" }));
    expect(useScaleHuntStore.getState().box).toBe(2);
    expect(screen.getByText("Learn the box")).toBeDefined();
  });

  it("asks for the mic before a played run, and counts no mistakes", () => {
    renderPanel("mic");
    fireEvent.click(screen.getByRole("button", { name: /practise/i }));
    expect(screen.getByText("Play all 12 notes")).toBeDefined();
    expect(screen.getByRole("button", { name: /turn on the mic/i })).toBeDefined();
    expect(screen.queryByText(/✕/)).toBeNull();
  });

  it("keeps the board behind the Start gate while the clock is stopped", () => {
    renderPanel("click", false);
    expect(screen.getByRole("button", { name: /start/i })).toBeDefined();
  });
});
