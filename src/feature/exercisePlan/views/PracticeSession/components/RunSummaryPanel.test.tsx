// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { PlanRun } from "../utils/planRuns";
import type { RunNote } from "../utils/timingGrade";
import { PlanHalfwayPanel, RunSummaryPanel } from "./RunSummaryPanel";

afterEach(cleanup);

const notes: RunNote[] = Array.from({ length: 12 }, (_, i) => ({ hit: true, timingMs: (i % 3) * 60 - 60, cents: null, measure: i % 2 }));

const run = (accuracy: number, onTimePct: number): PlanRun => ({
  accuracy,
  streak: 40,
  score: 900,
  timing: null,
  precision: null,
  onTimePct,
  timedNotes: notes.length,
  notes,
  lean: { kind: "on_beat" },
});

describe("RunSummaryPanel", () => {
  it("shows the share of notes hit, the share on time and the timing chart", () => {
    render(<RunSummaryPanel run={run(93, 68)} />);
    expect(screen.getByText("93%")).toBeTruthy();
    expect(screen.getByText("notes hit")).toBeTruthy();
    expect(screen.getByText("40 notes in a row at best")).toBeTruthy();
    expect(screen.getByText("68%")).toBeTruthy();
    expect(screen.getByText("on time")).toBeTruthy();
    expect(screen.getByText("of 12 timed notes")).toBeTruthy();
    expect(screen.getByText("Timing, note by note")).toBeTruthy();
  });
});

describe("PlanHalfwayPanel", () => {
  const titles = ["Chromatic", "Spider", "Skipping", "Legato", "G major"];

  it("tables the exercises played so far and names the next one", () => {
    render(<PlanHalfwayPanel titles={titles} done={3} runs={{ 0: run(96, 85), 2: run(93, 90) }} />);
    expect(screen.getByText("3 of 5 done")).toBeTruthy();
    expect(screen.getByText("Halfway there · 2 to go")).toBeTruthy();
    expect(screen.getByRole("button", { name: /1\. Chromatic/ })).toBeTruthy();
    // Played without the mic: in the table, but nothing to open.
    expect(screen.queryByRole("button", { name: /2\. Spider/ })).toBeNull();
    expect(screen.getByText("Not scored")).toBeTruthy();
    expect(screen.getByText("4. Legato")).toBeTruthy();
    expect(screen.getByText("Next")).toBeTruthy();
  });

  it("opens the run just played, and another on a click", () => {
    render(<PlanHalfwayPanel titles={titles} done={3} runs={{ 0: run(96, 85), 2: run(93, 90) }} />);
    const first = screen.getByRole("button", { name: /1\. Chromatic/ });
    const third = screen.getByRole("button", { name: /3\. Skipping/ });
    expect(third.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(first);
    expect(first.getAttribute("aria-pressed")).toBe("true");
    expect(third.getAttribute("aria-pressed")).toBe("false");
  });
});
