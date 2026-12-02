import { intervalBySemitones, semitonesBetween } from "feature/exercisePlan/intervals/intervalDefinitions";
import { cellMidi, shapeTargets } from "feature/exercisePlan/intervals/intervalShapes";
import { windowFitsInterval } from "feature/exercisePlan/intervals/intervalWindows";
import { computeClickTargets } from "feature/exercisePlan/views/PracticeSession/helpers/clickTargets";
import { NOTES } from "utils/audio/noteUtils";
import { describe, expect, it } from "vitest";

import { intervalClickBox04Exercise } from "./intervalClickBox04";
import { intervalClickBox59Exercise } from "./intervalClickBox59";
import { intervalClickBox812Exercise } from "./intervalClickBox812";
import { intervalClickLessonExercises } from "./intervalClickLessons";
import { intervalClickWholeFretboardExercise } from "./intervalClickWholeFretboard";

const exercises = [
  intervalClickBox04Exercise,
  intervalClickBox59Exercise,
  intervalClickBox812Exercise,
  intervalClickWholeFretboardExercise,
  ...intervalClickLessonExercises,
];

/** The single-interval lessons: the game places the root, the player clicks the interval. */
const givenRoot = exercises.filter((e) => e.noteHuntConfig?.rootGiven);
/** Everything else: the player places the root first. */
const twoClick = exercises.filter((e) => !e.noteHuntConfig?.rootGiven);
/** The two-click drills that move a narrow window every round. */
const movingWindow = twoClick.filter((e) => intervalClickLessonExercises.includes(e));
const fixedWindow = twoClick.filter((e) => !intervalClickLessonExercises.includes(e));

/** The 4th and the two 7ths have one shape from a root off the G–B pair; the rest two. */
const SINGLE_SHAPE = new Set(["P4", "m7", "M7"]);

describe("interval click drills", () => {
  it("lets the game place the root in exactly the eleven single-interval lessons", () => {
    expect(givenRoot).toHaveLength(11);
    expect(givenRoot.every((e) => e.id !== "interval_click_inversion_pairs" && e.id !== "interval_click_g_b_crossing")).toBe(true);
  });

  it.each(exercises.map((e) => [e.title, e] as const))("%s is a click-answered interval drill", (_title, exercise) => {
    expect(exercise.noteHuntConfig?.mode).toBe("intervalClick");
    expect(exercise.disableMic).toBe(true);
    // The prompt carries the root; the answer stays hidden in customGoal.
    expect(exercise.customGoalPrompt?.title).toBeTruthy();
    expect(exercise.customGoal).toBeTruthy();
    expect(exercise.customGoalRegion).toBeDefined();
  });

  // Every round asks for a root and the note its interval lands on. If a window
  // held no position of some note, that round would be unwinnable — and since the
  // roll is random, it would only show up for players, never in review.
  it.each(fixedWindow.map((e) => [e.title, e] as const))("%s can answer every note in its window", (_title, exercise) => {
    const { startFret, endFret } = exercise.customGoalRegion!;
    for (const note of NOTES) {
      const positions = computeClickTargets(note, startFret, endFret, exercise.customGoalStrings);
      expect(positions.length).toBeGreaterThan(0);
    }
  });

  it.each(exercises.map((e) => [e.title, e] as const))("%s rolls a fresh, solvable prompt", (_title, exercise) => {
    const rolled = exercise.rollHuntTarget!();
    expect(rolled.prompt?.title).toBeTruthy();
    expect(rolled.prompt?.subtitle).toBeTruthy();
    // The region has to come back with the roll: the session reads the window off
    // the rolled target, and an undefined one silently falls back to frets 0–12.
    expect(rolled.region).toBeDefined();
    if (fixedWindow.includes(exercise)) expect(rolled.region).toEqual(exercise.customGoalRegion);
    // Root and answer are different notes — an interval that lands back on the
    // root would make step 2 a repeat of step 1.
    expect(rolled.goal).not.toBe(rolled.prompt!.title);
  });

  // The player picks the root, so the round must hold at least one root the
  // interval can be played from as a real shape — never only a jump across the
  // neck or an answer below the root.
  it.each(twoClick.map((e) => [e.title, e] as const))("%s only asks rounds its window can answer with a shape", (_title, exercise) => {
    for (let i = 0; i < 60; i++) {
      const rolled = exercise.rollHuntTarget!();
      expect(rolled.prompt?.anchor).toBeUndefined();
      expect(
        windowFitsInterval(rolled.region!, rolled.prompt!.title, rolled.goal, exercise.customGoalStrings),
        `${rolled.prompt!.title} → ${rolled.goal} in ${rolled.region!.startFret}-${rolled.region!.endFret}`,
      ).toBe(true);
    }
  });

  it.each(movingWindow.map((e) => [e.title, e] as const))("%s moves a four-fret window every round", (_title, exercise) => {
    let previous = exercise.rollHuntTarget!();
    for (let i = 0; i < 40; i++) {
      const rolled = exercise.rollHuntTarget!();
      expect(rolled.region!.endFret - rolled.region!.startFret).toBe(3);
      expect(rolled.region!.startFret).not.toBe(previous.region!.startFret);
      previous = rolled;
    }
  });

  it.each(givenRoot.map((e) => [e.title, e] as const))(
    "%s places a root with every shape of the interval inside a six-fret window, and moves it",
    (_title, exercise) => {
      let previous = exercise.rollHuntTarget!();
      for (let i = 0; i < 40; i++) {
        const rolled = exercise.rollHuntTarget!();
        const anchor = rolled.prompt!.anchor!;
        const { startFret, endFret } = rolled.region!;
        const semitones = semitonesBetween(rolled.prompt!.title, rolled.goal);
        const interval = intervalBySemitones(semitones)!;
        const label = `${rolled.prompt!.title} ${interval.name} from ${anchor.string}-${anchor.fret}`;

        expect(anchor, label).toBeDefined();
        expect(endFret - startFret, label).toBe(5);
        expect(cellMidi(anchor) % 12, label).toBe(NOTES.indexOf(rolled.prompt!.title));
        expect(anchor.fret >= startFret && anchor.fret <= endFret, label).toBe(true);
        const shapes = shapeTargets(anchor, semitones, rolled.region!);
        expect(shapes.length, label).toBeGreaterThanOrEqual(SINGLE_SHAPE.has(interval.id) ? 1 : 2);
        expect(anchor, label).not.toEqual(previous.prompt!.anchor);
        previous = rolled;
      }
    },
  );

  it("never repeats the same root+interval pair twice in a row", () => {
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const rolled = intervalClickBox04Exercise.rollHuntTarget!();
      seen.push(`${rolled.prompt!.title}-${rolled.prompt!.subtitle}`);
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });
});
