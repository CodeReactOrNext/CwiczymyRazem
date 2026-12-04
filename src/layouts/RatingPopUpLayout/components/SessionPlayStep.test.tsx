// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ScoredRun } from "feature/exercisePlan/types/exercise.types";
import type { PlanRun, SessionRun } from "feature/exercisePlan/views/PracticeSession/utils/planRuns";
import type { RunNote } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";
import { afterEach, describe, expect, it, vi } from "vitest";

import { hasPlayStep, playEntries, SessionPlayStep } from "./SessionPlayStep";

vi.mock("./SessionLeaderboardCard", () => ({
  SessionLeaderboardCard: ({ runs }: { runs: ScoredRun[] }) => <p>standings for {runs[0]?.exerciseTitle}</p>,
}));
vi.mock("./RecentRunsCard", () => ({ RecentRunsCard: () => <p>last runs</p> }));

afterEach(cleanup);

// Bar 2 (index 1) loses three of its four notes.
const notes: RunNote[] = Array.from({ length: 12 }, (_, i) => ({
  hit: !(i % 3 === 1 && i > 1),
  timingMs: (i % 3) * 40 - 40,
  cents: null,
  measure: i % 3,
}));

const planRun = (accuracy: number): PlanRun => ({
  accuracy,
  streak: 31,
  score: 840,
  timing: { 3: 9, 2: 2, 1: 1 },
  precision: { medianOffsetMs: 40, biasMs: 0, measuredNotes: 12 },
  onTimePct: 75,
  timedNotes: notes.length,
  notes,
  lean: { kind: "on_beat" },
});

const scored = (exerciseId: string, exerciseTitle: string): ScoredRun => ({
  exerciseId,
  exerciseTitle,
  score: 1200,
  scoreType: "mic",
  previousBest: 900,
  bpm: 90,
});

const played: SessionRun[] = [
  { exerciseId: "chromatic", title: "Chromatic", run: planRun(96) },
  { exerciseId: "warmup", title: "Warm-up", run: null },
  { exerciseId: "spider", title: "Spider", run: planRun(84) },
];

describe("playEntries", () => {
  it("pairs each exercise played with its placing, by id or by title, in the order played", () => {
    const entries = playEntries(played, [scored("spider", "Spider"), scored("other-id", "Chromatic")]);
    expect(entries.map((entry) => [entry.title, entry.scored?.exerciseId ?? null])).toEqual([
      ["Chromatic", "other-id"],
      ["Warm-up", null],
      ["Spider", "spider"],
    ]);
  });

  it("keeps a placing whose exercise isn't among the played ones", () => {
    const entries = playEntries([], [scored("exam", "Exam")]);
    expect(entries).toEqual([{ key: "scored-exam", title: "Exam", run: null, scored: scored("exam", "Exam") }]);
  });

  it("tells the same exercise played twice apart, by place and by count", () => {
    const twice: SessionRun[] = [played[0], played[2], { ...played[0], run: planRun(70) }];
    const entries = playEntries(twice, []);
    expect(entries.map((entry) => [entry.key, entry.title])).toEqual([
      ["played-0", "Chromatic"],
      ["played-1", "Spider"],
      ["played-2", "Chromatic (2)"],
    ]);
  });
});

describe("hasPlayStep", () => {
  it("is there for a timed run or a placing, not for exercises played on the clock alone", () => {
    expect(hasPlayStep([{ exerciseId: "a", title: "A", run: null }], [])).toBe(false);
    expect(hasPlayStep([{ exerciseId: "a", title: "A", run: planRun(90) }], [])).toBe(true);
    expect(hasPlayStep([], [scored("a", "A")])).toBe(true);
  });
});

describe("SessionPlayStep", () => {
  it("tables every exercise, opens the first with a run, and another on a click", () => {
    render(<SessionPlayStep played={played} scoredRuns={[scored("spider", "Spider")]} />);
    expect(screen.getByText("2 of 3 exercises scored")).toBeTruthy();
    // The halfway panel's columns.
    expect(screen.getByText("Notes hit")).toBeTruthy();
    expect(screen.getByText("On time")).toBeTruthy();
    // Played on the clock alone: a row, but nothing to open.
    expect(screen.getByText("Timer only, no score")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Warm-up/ })).toBeNull();

    const chromatic = screen.getByRole("button", { name: /1\. Chromatic/ });
    const spider = screen.getByRole("button", { name: /3\. Spider/ });
    expect(chromatic.getAttribute("aria-pressed")).toBe("true");
    expect(chromatic.textContent).toContain("96%");
    expect(spider.textContent).toContain("84%");
    // Beside the table: the run's figures, its score and its timing.
    expect(screen.getByText("31 notes in a row at best")).toBeTruthy();
    expect(screen.getByText("Score 840")).toBeTruthy();
    expect(screen.getByText("Timing, note by note")).toBeTruthy();
    // Not on a leaderboard: no standings under it.
    expect(screen.queryByText(/standings/)).toBeNull();

    fireEvent.click(spider);
    expect(spider.getAttribute("aria-pressed")).toBe("true");
    expect(chromatic.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(`90 BPM · Score ${(1200).toLocaleString()}`)).toBeTruthy();
    expect(screen.getByText("standings for Spider")).toBeTruthy();
    expect(screen.getByText("last runs")).toBeTruthy();
  });

  it("opens the second run of an exercise played twice", () => {
    const twice: SessionRun[] = [played[0], { ...played[0], run: planRun(70) }];
    render(<SessionPlayStep played={twice} scoredRuns={[]} />);
    const [first, second] = screen.getAllByRole("button");
    expect(second.textContent).toContain("Chromatic (2)");
    // Only its row says 70% until it is open.
    expect(screen.getAllByText("70%")).toHaveLength(1);
    fireEvent.click(second);
    expect(second.getAttribute("aria-pressed")).toBe("true");
    expect(first.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getAllByText("70%")).toHaveLength(2);
  });

  it("shows a placing without a run by its score, and opens its standings", () => {
    render(<SessionPlayStep played={[played[0]]} scoredRuns={[scored("exam", "Exam")]} />);
    const exam = screen.getByRole("button", { name: /Exam/ });
    expect(exam.textContent).toBe(`2. ExamScore ${(1200).toLocaleString()}`);
    expect(screen.queryByText(/standings/)).toBeNull();
    fireEvent.click(exam);
    expect(screen.getByText("standings for Exam")).toBeTruthy();
  });

  it("names the bar that slipped, with its notes", () => {
    render(<SessionPlayStep played={[played[0]]} scoredRuns={[]} />);
    expect(screen.getByText("Bar 2 slipped: 1 of 4 notes hit")).toBeTruthy();
    expect(screen.getByText("75%", { selector: "div" })).toBeTruthy();
    expect(screen.getByText("on time")).toBeTruthy();
    expect(screen.getByText("31 notes in a row at best · score 840")).toBeTruthy();
    // The lean in the strip's words, so the two never disagree.
    expect(screen.getByText("Right on the beat")).toBeTruthy();
    expect(screen.getByText("Timing, note by note")).toBeTruthy();
    // One exercise: no setlist to choose from.
    expect(screen.queryByRole("button")).toBeNull();
  });
});
