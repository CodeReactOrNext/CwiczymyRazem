// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { computeClickTargets } from "../helpers/clickTargets";
import { useIntervalClickHunt } from "./useIntervalClickHunt";

// A → Perfect 5th ↑ → E, on the A and low E strings, frets 0–12:
// A sits at 6-5, 5-0 and 5-12; E at 6-0, 6-12 and 5-7. Only the A at 6-5 has
// the E a 5th above it (5-7) within reach. C → G: C at 5-3 and 6-8, and only
// 6-8 has its G (5-10) within reach.
const setup = (root = "A", target = "E", startFret = 0, endFret = 12, strings: number[] | undefined = [5, 6]) =>
  renderHook(({ r, t }) => useIntervalClickHunt(r, t, startFret, endFret, strings), {
    initialProps: { r: root, t: target },
  });

describe("useIntervalClickHunt", () => {
  it("starts on the root step with every root position open as a choice", () => {
    const { result } = setup();
    expect(result.current.state.phase).toBe("root");
    expect(result.current.state.rootGiven).toBe(false);
    expect(result.current.state.rootPositions).toHaveLength(3);
    expect(result.current.state.rootPositions).toContainEqual({ string: 6, fret: 5 });
    expect(result.current.state.rootPositions).toContainEqual({ string: 5, fret: 0 });
    expect(result.current.state.rootPositions).toContainEqual({ string: 5, fret: 12 });
    // Nothing to answer in step 2 yet — the interval is measured from a root the
    // player hasn't picked.
    expect(result.current.state.intervalPositions).toEqual([]);
    expect(result.current.state.anchor).toBeNull();
    expect(result.current.state.complete).toBe(false);
  });

  it("opens the interval step on a single root click, and measures it from there", () => {
    const { result } = setup();

    // The answer note is a wrong click while the root step is still open.
    act(() => result.current.registerClick(5, 7));
    expect(result.current.state.phase).toBe("root");
    expect(result.current.state.lastClick?.correct).toBe(false);
    expect(result.current.state.mistakeCount).toBe(1);

    act(() => result.current.registerClick(6, 5));
    expect(result.current.state.phase).toBe("interval");
    expect(result.current.state.anchor).toEqual({ string: 6, fret: 5 });
    expect(result.current.state.foundRootKeys).toEqual(["6-5"]);
    // Only the E a 5th above THAT A counts — the ones at 6-0 and 6-12 are the
    // right note in the wrong place.
    expect(result.current.state.intervalPositions).toEqual([{ string: 5, fret: 7 }]);
    expect(result.current.state.complete).toBe(false);
  });

  it("counts the answer note out of reach of the placed root as a mistake", () => {
    const { result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(6, 12)); // an E, seven frets away
    expect(result.current.state.mistakeCount).toBe(1);
    expect(result.current.state.complete).toBe(false);
  });

  it("counts the answer note below the placed root as a mistake", () => {
    // A at 6-5; the E at 6-0 is a 4th below it, not a 5th above.
    const { result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(6, 0));
    expect(result.current.state.mistakeCount).toBe(1);
    expect(result.current.state.complete).toBe(false);
  });

  it("does not place a root the interval can't be played from, and charges nothing for it", () => {
    const { result } = setup();

    // The open A: its 5th above is seven frets up the string or out of reach.
    act(() => result.current.registerClick(5, 0));
    expect(result.current.state.phase).toBe("root");
    expect(result.current.state.anchor).toBeNull();
    expect(result.current.state.mistakeCount).toBe(0);
    expect(result.current.state.correctClicks).toBe(0);
    expect(result.current.state.deadEnd).toMatchObject({ string: 5, fret: 0 });

    // Another root still works, and clears the notice.
    act(() => result.current.registerClick(6, 5));
    expect(result.current.state.phase).toBe("interval");
    expect(result.current.state.deadEnd).toBeNull();
  });

  it("completes the round on the second click", () => {
    const { result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    expect(result.current.state.complete).toBe(true);
    expect(result.current.state.correctClicks).toBe(2);
    expect(result.current.state.accuracy).toBe(100);
    expect(result.current.state.gameState.score).toBe(result.current.state.maxPossibleScore);
  });

  it("stops grading clicks once the round is solved", () => {
    const { result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    act(() => result.current.registerClick(5, 3));
    expect(result.current.state.mistakeCount).toBe(0);
    expect(result.current.state.correctClicks).toBe(2);
  });

  it("does not punish re-tapping the placed root during the interval step", () => {
    const { result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(6, 5));
    expect(result.current.state.mistakeCount).toBe(0);
    expect(result.current.state.phase).toBe("interval");
  });

  it("keeps counting mistakes across prompts", () => {
    const { rerender, result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 3)); // C, neither root nor answer
    expect(result.current.state.mistakeCount).toBe(1);

    // A fresh prompt resets progress but never forgives earlier mistakes — the
    // exam's 3-strike limit has to see the whole session.
    rerender({ r: "C", t: "G" });
    expect(result.current.state.mistakeCount).toBe(1);
    expect(result.current.state.phase).toBe("root");
    expect(result.current.state.anchor).toBeNull();
    expect(result.current.state.foundRootKeys).toEqual([]);
    expect(result.current.state.rootPositions).toHaveLength(2);
    expect(result.current.state.rootPositions).toContainEqual({ string: 5, fret: 3 });
  });

  it("carries score across prompts and grades on every round presented", () => {
    const { rerender, result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    const bankedScore = result.current.state.gameState.score;
    expect(bankedScore).toBeGreaterThan(0);

    rerender({ r: "C", t: "G" });
    expect(result.current.state.gameState.score).toBe(bankedScore);
    // The fresh prompt hasn't asked anything of the player yet: if the clock
    // ran out right now, the run was spotless.
    expect(result.current.state.accuracy).toBe(100);

    act(() => result.current.registerClick(6, 8)); // C on the low E string
    expect(result.current.state.gameState.score).toBeGreaterThan(bankedScore);
    expect(result.current.state.accuracy).toBe(100);
  });

  it("counts a round that ran out unanswered as missed clicks", () => {
    const { rerender, result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    rerender({ r: "C", t: "G" });
    act(() => result.current.registerClick(6, 8)); // root placed, interval never found
    rerender({ r: "A", t: "E" });
    // 3 landed of the 4 the two finished rounds asked for.
    expect(result.current.state.accuracy).toBe(75);
  });

  it("counts solved rounds across prompts and starts them over on a new run", () => {
    let runKey = 0;
    const { rerender, result } = renderHook(({ r, t }) => useIntervalClickHunt(r, t, 0, 12, [5, 6], runKey), {
      initialProps: { r: "A", t: "E" },
    });

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    expect(result.current.state.solvedRounds).toBe(1);

    rerender({ r: "C", t: "G" });
    act(() => result.current.registerClick(6, 8));
    expect(result.current.state.solvedRounds).toBe(1);
    act(() => result.current.registerClick(5, 10));
    expect(result.current.state.solvedRounds).toBe(2);

    runKey = 1;
    rerender({ r: "C", t: "G" });
    expect(result.current.state.solvedRounds).toBe(0);
  });

  it("builds one multiplier across rounds instead of restarting it every prompt", () => {
    const { rerender, result } = setup();

    act(() => result.current.registerClick(6, 5));
    act(() => result.current.registerClick(5, 7));
    expect(result.current.state.gameState.multiplier).toBe(1);

    rerender({ r: "C", t: "G" });
    act(() => result.current.registerClick(6, 8));
    act(() => result.current.registerClick(5, 10));

    rerender({ r: "A", t: "E" });
    act(() => result.current.registerClick(6, 5));
    expect(result.current.state.correctClicks).toBe(5);
    expect(result.current.state.gameState.multiplier).toBe(2);
  });

  it("ignores an unknown note name instead of demanding impossible cells", () => {
    const { result } = setup("H", "E");
    expect(result.current.state.rootPositions).toEqual([]);
    // No root to place → the interval step is open immediately, on every position.
    expect(result.current.state.phase).toBe("interval");
    expect(result.current.state.intervalPositions).toEqual(computeClickTargets("E", 0, 12, [5, 6]));
  });
});

describe("useIntervalClickHunt with the root placed by the drill", () => {
  // A → Minor 3rd ↑ → C, the root on the low E at fret 5, frets 3–8, every string.
  const given = (anchor = { string: 6, fret: 5 }) =>
    renderHook(
      ({ r, t, a }) => useIntervalClickHunt(r, t, 3, 8, undefined, 0, true, a),
      { initialProps: { r: "A", t: "C", a: anchor } },
    );

  it("opens straight on the interval, measured from the placed root", () => {
    const { result } = given();
    expect(result.current.state.rootGiven).toBe(true);
    expect(result.current.state.phase).toBe("interval");
    expect(result.current.state.anchor).toEqual({ string: 6, fret: 5 });
    expect(result.current.state.rootPositions).toEqual([{ string: 6, fret: 5 }]);
  });

  it("takes either shape from the lesson", () => {
    const { result } = given();
    expect(result.current.state.intervalPositions).toHaveLength(2);
    expect(result.current.state.intervalPositions).toContainEqual({ string: 6, fret: 8 });
    expect(result.current.state.intervalPositions).toContainEqual({ string: 5, fret: 3 });

    act(() => result.current.registerClick(5, 3));
    expect(result.current.state.complete).toBe(true);
    expect(result.current.state.correctClicks).toBe(1);
    expect(result.current.state.accuracy).toBe(100);
    expect(result.current.state.gameState.score).toBe(result.current.state.maxPossibleScore);
  });

  it("counts a wrong click as a mistake", () => {
    const { result } = given();
    act(() => result.current.registerClick(5, 4)); // C# — a major 3rd
    expect(result.current.state.mistakeCount).toBe(1);
    expect(result.current.state.complete).toBe(false);
  });

  it("asks one click a round, so an unanswered round costs one", () => {
    const { rerender, result } = given();

    act(() => result.current.registerClick(6, 8));
    rerender({ r: "A", t: "C", a: { string: 4, fret: 7 } }); // the A on the D string
    rerender({ r: "A", t: "C", a: { string: 6, fret: 5 } });
    // Round 1 solved, round 2 left unanswered: one of the two clicks landed.
    expect(result.current.state.accuracy).toBe(50);
  });
});
