import { cellMidi, shapeTargets } from "feature/exercisePlan/intervals/intervalShapes";
import { getNotePositionsInRange } from "feature/exercisePlan/scales/fretboardMapper";
import { NOTES } from "utils/audio/noteUtils";
import { describe, expect, it } from "vitest";

import { intervalHuntSetExercises } from "./intervalHuntSets";

describe("interval hunt sets", () => {
  it.each(intervalHuntSetExercises.map((e) => [e.title, e] as const))(
    "%s confines every round to a fresh four-fret window holding both notes",
    (_title, exercise) => {
      expect(exercise.disableMic).toBeFalsy();
      expect(exercise.customGoalRegion).toBeDefined();
      let previous = exercise.rollHuntTarget!();
      for (let i = 0; i < 40; i++) {
        const rolled = exercise.rollHuntTarget!();
        const { startFret, endFret } = rolled.region!;
        expect(endFret - startFret).toBe(3);
        for (const note of [rolled.prompt!.title, rolled.goal]) {
          const positions = getNotePositionsInRange(NOTES.indexOf(note), startFret, endFret);
          expect(positions.length, `${note} in ${startFret}-${endFret}`).toBeGreaterThan(0);
        }
        expect(startFret).not.toBe(previous.region!.startFret);
        previous = rolled;
      }
    },
  );

  // The neck shows where the root is and never where the answer is.
  it.each(intervalHuntSetExercises.map((e) => [e.title, e] as const))(
    "%s marks the root inside the window, each one a way into the answer",
    (_title, exercise) => {
      for (let i = 0; i < 40; i++) {
        const { goal, prompt, region } = exercise.rollHuntTarget!();
        const cells = prompt!.rootCells!;
        expect(cells.length).toBeGreaterThan(0);
        const semitones = (NOTES.indexOf(goal) - NOTES.indexOf(prompt!.title) + 12) % 12;
        for (const cell of cells) {
          expect(cell.fret).toBeGreaterThanOrEqual(region!.startFret);
          expect(cell.fret).toBeLessThanOrEqual(region!.endFret);
          expect(NOTES[cellMidi(cell) % 12], `${prompt!.title} at ${cell.string}/${cell.fret}`).toBe(prompt!.title);
          expect(shapeTargets(cell, semitones, region!).length).toBeGreaterThan(0);
        }
      }
    },
  );

  // The first played set asks for the root and the interval only; reading the
  // window as well was one thing too many (feedback #76). The rule starts with
  // the next set.
  it("takes any octave in Seconds & Thirds only", () => {
    const anyOctave = intervalHuntSetExercises
      .filter((exercise) => exercise.noteHuntConfig?.anyOctave)
      .map((exercise) => exercise.id);
    expect(anyOctave).toEqual(["interval_hunt_seconds_thirds"]);
  });
});
