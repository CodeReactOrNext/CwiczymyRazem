// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useExerciseStanding } from "../../../hooks/useExerciseStanding";
import type { Exercise } from "../../../types/exercise.types";
import { LeaderboardButton } from "./LeaderboardButton";

const openLeaderboard = vi.fn();

vi.mock("../contexts/SessionUIContext", () => ({
  useSessionUI: () => ({ openLeaderboard }),
}));

vi.mock("../../../hooks/useExerciseStanding", () => ({
  useExerciseStanding: vi.fn(),
}));

const exercise = {
  id: "alt_picking_16ths",
  title: "Alternate Picking — 16th Notes",
  metronomeSpeed: { min: 60, max: 200, recommended: 120 },
} as unknown as Exercise;

const standing = (data: { score: number; rank: number } | null) =>
  vi.mocked(useExerciseStanding).mockReturnValue({ data } as ReturnType<typeof useExerciseStanding>);

describe("LeaderboardButton", () => {
  beforeEach(() => openLeaderboard.mockClear());
  afterEach(cleanup);

  it("shows the player's place and opens the board", () => {
    standing({ score: 8420, rank: 14 });
    render(<LeaderboardButton exercise={exercise} />);

    const key = screen.getByRole("button");
    expect(key.textContent).toContain("#14");
    fireEvent.click(key);
    expect(openLeaderboard).toHaveBeenCalledTimes(1);
  });

  it("reads 100+ for a place past the listed top", () => {
    standing({ score: 120, rank: 340 });
    render(<LeaderboardButton exercise={exercise} />);
    expect(screen.getByRole("button").textContent).toContain("100+");
  });

  it("is a plain trophy key before the player holds a score", () => {
    standing(null);
    render(<LeaderboardButton exercise={exercise} />);
    expect(screen.getByRole("button").textContent).not.toMatch(/#\d/);
  });

  it("stays out of exams and of exercises without a board", () => {
    standing(null);
    const { container, rerender } = render(<LeaderboardButton exercise={exercise} examMode />);
    expect(container.textContent).toBe("");

    rerender(<LeaderboardButton exercise={{ ...exercise, id: "scale_practice_configurable" } as Exercise} />);
    expect(container.textContent).toBe("");
  });
});
