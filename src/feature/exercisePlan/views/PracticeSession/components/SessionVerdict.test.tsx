// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RunLean } from "../utils/runLean";
import type { RunVerdict } from "../utils/runVerdict";
import { BarDrillStrip, RunVerdictStrip } from "./SessionVerdict";

vi.mock("components/Mascot/Kostek", () => ({ Kostek: ({ mood }: { mood: string }) => <i data-testid='kostek'>{mood}</i> }));

afterEach(cleanup);

interface StripOptions {
  lean?: RunLean;
  streakOf?: "notes" | "answers";
  isLast?: boolean;
}

const renderStrip = (verdict: RunVerdict, onDrill?: (measure: number) => void, options: StripOptions = {}) => {
  const onAgain = vi.fn();
  const onContinue = vi.fn();
  render(
    <RunVerdictStrip
      verdict={verdict}
      minutes={2}
      nextTitle='Slow Melody'
      onAgain={onAgain}
      onDrill={onDrill}
      onContinue={onContinue}
      {...options}
    />,
  );
  return { onAgain, onContinue };
};

describe("RunVerdictStrip", () => {
  it("confirms the time and names what is next when nothing was judged", () => {
    renderStrip({ kind: "time" });
    expect(screen.getByText("2 min done")).toBeDefined();
    expect(screen.getByText("Next: Slow Melody")).toBeDefined();
  });

  it("answers a clean run with its numbers, focused on Continue", () => {
    const { onContinue } = renderStrip({ kind: "clean", accuracy: 98, streak: 45 });
    expect(screen.getByText("Clean run")).toBeDefined();
    expect(screen.getByText("98% hit · 45 notes in a row")).toBeDefined();
    const next = screen.getByRole("button", { name: "Continue" });
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("offers the weak bar of a rough run on its own", () => {
    const onDrill = vi.fn();
    renderStrip({ kind: "rough", accuracy: 70, streak: 9, weakMeasure: 2 }, onDrill);
    expect(screen.getByText("Bar 3 slipped")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Bar 3, slower" }));
    expect(onDrill).toHaveBeenCalledWith(2);
  });

  it("says where a timed run sat against the beat instead of its numbers", () => {
    renderStrip(
      { kind: "rough", accuracy: 84, streak: 30, weakMeasure: 4 },
      undefined,
      { lean: { kind: "lean", side: "late", ms: 49, bars: { from: 5, to: 7 } } },
    );
    expect(screen.getByText("Late in bars 5–7, about 49 ms behind the beat")).toBeDefined();
    expect(screen.queryByText(/in a row/)).toBeNull();
  });

  it("names one bar, the whole run, or a run on the beat", () => {
    const { unmount } = render(
      <RunVerdictStrip
        verdict={{ kind: "clean", accuracy: 95, streak: 40 }} minutes={2} nextTitle=''
        lean={{ kind: "lean", side: "early", ms: 120, bars: { from: 3, to: 3 } }}
        onAgain={() => {}} onContinue={() => {}}
      />,
    );
    expect(screen.getByText("Early in bar 3, about 120 ms ahead of the beat")).toBeDefined();
    unmount();
    renderStrip({ kind: "clean", accuracy: 95, streak: 40 }, undefined, { lean: { kind: "on_beat" } });
    expect(screen.getByText("Right on the beat")).toBeDefined();
  });

  it("counts a quiz's streak in answers", () => {
    renderStrip({ kind: "rough", accuracy: 80, streak: 1, weakMeasure: null }, undefined, { streakOf: "answers" });
    expect(screen.getByText("80% right · 1 answer in a row")).toBeDefined();
  });

  it("finishes the plan from its last exercise", () => {
    const { onContinue } = renderStrip({ kind: "time" }, undefined, { isLast: true });
    expect(screen.getByText("That was the last one")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("keeps the drill to itself where the session cannot run one", () => {
    const { onAgain } = renderStrip({ kind: "rough", accuracy: 70, streak: 9, weakMeasure: 2 });
    expect(screen.queryByRole("button", { name: "Bar 3, slower" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Again" }));
    expect(onAgain).toHaveBeenCalledOnce();
  });
});

describe("BarDrillStrip", () => {
  const strip = (passes: number) => (
    <BarDrillStrip bar={3} bpm={60} passes={passes} isPlaying={false} onToggle={() => {}} onLeave={() => {}} />
  );

  it("shows the clean passes so far", () => {
    render(strip(1));
    expect(screen.getByRole("img", { name: "1 of 3 clean passes" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Skip" })).toBeDefined();
  });

  it("ends on Continue once they are all in", () => {
    render(strip(3));
    expect(screen.getByText("Got it")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDefined();
  });
});
