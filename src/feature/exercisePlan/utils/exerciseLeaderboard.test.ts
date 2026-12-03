import { describe, expect, it } from "vitest";

import { EXERCISE_LEADERBOARD_SIZE, formatExercisePlace } from "./exerciseLeaderboard";

describe("formatExercisePlace", () => {
  it("shows places inside the board as #n", () => {
    expect(formatExercisePlace(1)).toBe("#1");
    expect(formatExercisePlace(EXERCISE_LEADERBOARD_SIZE)).toBe("#100");
  });

  it("shows places past the board as 100+", () => {
    expect(formatExercisePlace(EXERCISE_LEADERBOARD_SIZE + 1)).toBe("100+");
    expect(formatExercisePlace(300)).toBe("100+");
  });
});
