import { describe, expect, it } from "vitest";

import {
  answerScaleHunt,
  formatScaleHuntTime,
  isScaleHuntDone,
  newScaleHuntRun,
  scaleHuntExpected,
  type ScaleHuntHints,
  type ScaleHuntOrder,
  type ScaleHuntRun,
  scaleHuntSequence,
  scaleHuntTotal,
} from "./scaleHuntRun";

const BOX = 12;

const play = (order: ScaleHuntOrder, answers: (number | null)[], hints: ScaleHuntHints = "none") => {
  let run: ScaleHuntRun = newScaleHuntRun();
  const outcomes: string[] = [];
  answers.forEach((pitchIndex, i) => {
    const result = answerScaleHunt(run, { pitchIndex, order, hints, boxSize: BOX, now: 1_000 + i * 1_000 });
    run = result.run;
    outcomes.push(result.outcome);
  });
  return { run, outcomes };
};

const up = [...Array(BOX).keys()];

describe("scaleHuntSequence", () => {
  it("has no order for any order", () => {
    expect(scaleHuntSequence("any", BOX)).toBeNull();
  });

  it("goes up, down, and up and back without the top note twice", () => {
    expect(scaleHuntSequence("up", 4)).toEqual([0, 1, 2, 3]);
    expect(scaleHuntSequence("down", 4)).toEqual([3, 2, 1, 0]);
    expect(scaleHuntSequence("upAndBack", 4)).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(scaleHuntTotal("upAndBack", BOX)).toBe(23);
  });
});

describe("answerScaleHunt", () => {
  it("finds the box in any order and ignores a note found twice", () => {
    const { run, outcomes } = play("any", [5, 5, 0, 11]);
    expect(outcomes).toEqual(["found", "repeat", "found", "found"]);
    expect(run.found).toEqual([5, 0, 11]);
    expect(run.steps).toBe(3);
  });

  it("counts a spot outside the box as a mistake", () => {
    const { run, outcomes } = play("any", [null, 3]);
    expect(outcomes).toEqual(["wrong", "found"]);
    expect(run.mistakes).toBe(1);
  });

  it("waits on a box note played out of turn, without a mistake", () => {
    const { run, outcomes } = play("up", [0, 2, 1]);
    expect(outcomes).toEqual(["found", "early", "found"]);
    expect(run.mistakes).toBe(0);
    expect(scaleHuntExpected(run, "up", BOX)).toBe(2);
  });

  it("starts high to low from the top", () => {
    expect(scaleHuntExpected(newScaleHuntRun(), "down", BOX)).toBe(11);
  });

  it("turns around at the top and fills the neck in again on the way down", () => {
    const { run } = play("upAndBack", [...up, 10]);
    expect(run.steps).toBe(13);
    expect(run.found).toEqual([11, 10]);
    expect(scaleHuntExpected(run, "upAndBack", BOX)).toBe(9);
  });

  it("finishes after the last find and takes nothing more", () => {
    const { run } = play("up", up);
    expect(isScaleHuntDone(run, "up", BOX)).toBe(true);
    expect(run.finishedAt).toBe(12_000);
    expect(answerScaleHunt(run, { pitchIndex: 0, order: "up", hints: "none", boxSize: BOX, now: 99_000 }).outcome).toBe("over");
  });

  it("pays less with hints on", () => {
    expect(play("any", [0], "none").run.score).toBe(10);
    expect(play("any", [0], "roots").run.score).toBe(6);
    expect(play("any", [0], "all").run.score).toBe(2);
  });

  it("starts the clock on the first answer, right or wrong", () => {
    const { run } = play("any", [null]);
    expect(run.startedAt).toBe(1_000);
  });
});

describe("formatScaleHuntTime", () => {
  it("reads minutes and seconds", () => {
    expect(formatScaleHuntTime({ ...newScaleHuntRun(), startedAt: 0, finishedAt: 41_400 })).toBe("0:41");
    expect(formatScaleHuntTime({ ...newScaleHuntRun(), startedAt: 0, finishedAt: 75_000 })).toBe("1:15");
  });
});
