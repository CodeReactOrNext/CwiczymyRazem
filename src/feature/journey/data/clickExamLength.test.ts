import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { describe, expect, it } from "vitest";

import { journeyModules } from "./journeyModules";

/** The whole-neck exams keep their own, longer clock. */
const WHOLE_NECK_EXAMS = new Set([
  "interval_click_whole_fretboard",
  "fret_click_whole_natural",
  "fret_click_whole_chromatic",
]);

const clickExams = journeyModules.flatMap((module) =>
  module.stages.flatMap((stage) =>
    stage.steps
      .map((step) => exercisesAgregat.find((exercise) => exercise.id === step.suggestedExerciseId))
      .filter((exercise) => exercise?.noteHuntConfig?.mode === "click" || exercise?.noteHuntConfig?.mode === "intervalClick"),
  ),
);

describe("click exams on the learning paths", () => {
  it("finds the click exams of both clicking paths", () => {
    expect(clickExams.length).toBeGreaterThan(20);
  });

  it.each(clickExams.map((exercise) => [exercise!.id, exercise!] as const))("%s has the exam length it should", (id, exercise) => {
    if (WHOLE_NECK_EXAMS.has(id)) {
      expect(exercise.examTimeInMinutes).toBeUndefined();
    } else {
      // One minute as an exam; practice keeps its own length.
      expect(exercise.examTimeInMinutes).toBe(1);
      expect(exercise.timeInMinutes).toBeGreaterThan(1);
    }
  });
});
