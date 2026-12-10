import { describe, expect, it } from "vitest";

import type { Exercise } from "../types/exercise.types";
import {
  addBreak,
  canAddBreak,
  formatBreak,
  fromPlanRows,
  getBreakAfter,
  keepPlanSettings,
  movePlanRow,
  removePlanExercise,
  setBreakMinutes,
  toPlanRows,
} from "./planBreaks";

const ex = (id: string, breakAfter?: number) =>
  ({ id, timeInMinutes: 5, ...(breakAfter ? { breakAfter } : {}) }) as Exercise;
/** "a 2 b" — the ids with the breaks between them. */
const shape = (exercises: Exercise[]) =>
  toPlanRows(exercises).map((row) => (row.kind === "break" ? row.minutes : row.id)).join(" ");

describe("planBreaks", () => {
  it("lists a break as a row after its exercise and reads it back", () => {
    const plan = [ex("a"), ex("b", 2), ex("c")];
    expect(shape(plan)).toBe("a b 2 c");
    expect(fromPlanRows(toPlanRows(plan))).toEqual(plan);
  });

  it("numbers the exercises only", () => {
    const rows = toPlanRows([ex("a", 2), ex("b")]);
    expect(rows.map((row) => (row.kind === "exercise" ? row.number : null))).toEqual([1, null, 2]);
  });

  it("adds a break in the middle, then around it, then at the end", () => {
    let plan = [ex("a"), ex("b"), ex("c"), ex("d")];
    plan = addBreak(plan);
    expect(shape(plan)).toBe("a b 2 c d");
    plan = addBreak(addBreak(plan));
    expect(shape(plan)).toBe("a 2 b 2 c 2 d");
    expect(canAddBreak(plan)).toBe(true);
    plan = addBreak(plan);
    expect(shape(plan)).toBe("a 2 b 2 c 2 d 2");
    expect(canAddBreak(plan)).toBe(false);
    expect(addBreak(plan)).toEqual(plan);
    expect(canAddBreak([])).toBe(false);
  });

  it("drags a break like an exercise", () => {
    const plan = [ex("a"), ex("b", 2), ex("c")];
    expect(shape(movePlanRow(plan, 2, 1))).toBe("a 2 b c");
    // Above everything there is nothing to rest from.
    expect(shape(movePlanRow(plan, 2, 0))).toBe("a 2 b c");
    // The exercise moves away, its break stays where it was.
    expect(shape(movePlanRow(plan, 1, 0))).toBe("b a 2 c");
  });

  it("makes one break of two that meet", () => {
    expect(shape(removePlanExercise([ex("a", 2), ex("b", 5), ex("c")], "b"))).toBe("a 5 c");
  });

  it("keeps the break of a removed exercise", () => {
    expect(shape(removePlanExercise([ex("a"), ex("b", 2), ex("c")], "b"))).toBe("a 2 c");
    expect(shape(removePlanExercise([ex("a", 2)], "a"))).toBe("");
  });

  it("changes and removes a break", () => {
    const plan = [ex("a", 2), ex("b")];
    expect(shape(setBreakMinutes(plan, "break:a", 5))).toBe("a 5 b");
    const cleared = setBreakMinutes(plan, "break:a", null);
    expect(cleared[0]).not.toHaveProperty("breakAfter");
  });

  it("carries the plan's settings over to a new version of the item", () => {
    const from = { ...ex("a", 2), rests: { playSeconds: 60, restSeconds: 30 } };
    expect(keepPlanSettings(from, ex("a"))).toEqual(from);
    expect(keepPlanSettings(ex("a"), ex("a"))).not.toHaveProperty("breakAfter");
  });

  it("writes a break under a minute in seconds", () => {
    expect(formatBreak(0.5, "min")).toBe("30 s");
    expect(formatBreak(2, "min")).toBe("2 min");
  });

  it("takes no break after the last exercise", () => {
    const plan = [ex("a", 2), ex("b", 3)];
    expect(getBreakAfter(plan, 0)).toBe(2);
    expect(getBreakAfter(plan, 1)).toBeNull();
  });
});
