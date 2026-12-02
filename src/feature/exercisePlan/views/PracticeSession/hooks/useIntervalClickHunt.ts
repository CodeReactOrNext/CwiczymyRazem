import { semitonesBetween } from "feature/exercisePlan/intervals/intervalDefinitions";
import { shapeTargets } from "feature/exercisePlan/intervals/intervalShapes";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ClickTarget } from "../helpers/clickTargets";
import { clickTargetKey, computeClickTargets, multiplierForFoundCount, scoreForFoundCount } from "../helpers/clickTargets";
import type { GameState } from "./noteMatchingFeedback";

/** Which half of the round the player is on: place the root, then the interval. */
export type IntervalClickPhase = "root" | "interval";

export interface IntervalClickState {
  phase: IntervalClickPhase;
  /** Every position of the ROOT inside the window — step 1 takes any ONE of them.
   *  Just the placed one when the game puts the root on the neck itself. */
  rootPositions: ClickTarget[];
  /** Cells that count as the interval from the placed root — empty until it is placed. */
  intervalPositions: ClickTarget[];
  /** The root position the player picked; the interval is measured from here. */
  anchor: ClickTarget | null;
  /** The game placed the root, so a round is one click: the interval. */
  rootGiven: boolean;
  /** The placed root, as a one-element list — the board marks cells by key. */
  foundRootKeys: string[];
  foundIntervalKeys: string[];
  /** Most recent click outcome, for transient flash feedback — `id` increments on
   *  every scored click so the same cell can flash twice. `elapsedSeconds` is set
   *  only on a correct click, counted from when the step started. */
  lastClick: { string: number; fret: number; correct: boolean; id: number; elapsedSeconds?: number } | null;
  /** The last click picked a root the interval can't be played from inside the
   *  window. It isn't placed and costs nothing; the player is asked for another. */
  deadEnd: { string: number; fret: number; id: number } | null;
  gameState: GameState;
  accuracy: number;
  maxPossibleScore: number;
  maxCombo: number;
  /** Wrong clicks across the whole exercise (every rotation), never reset. */
  mistakeCount: number;
  /** Correct clicks across the whole exercise — one or two per solved round. */
  correctClicks: number;
  /** Rounds answered in full across the whole exercise. */
  solvedRounds: number;
  /** Every click the current prompt asks for has landed. */
  complete: boolean;
}

const keyOf = clickTargetKey;

interface BuildArgs {
  rootPositions: ClickTarget[];
  intervalPositions: ClickTarget[];
  anchor: ClickTarget | null;
  rootGiven: boolean;
  foundIntervalKey: string | null;
  lastClick: IntervalClickState["lastClick"];
  deadEnd: IntervalClickState["deadEnd"];
  correctClicks: number;
  bankedTotal: number;
  mistakeCount: number;
  solvedRounds: number;
}

/** Clicks a round asks of the player: the root (unless it is given or there is
 *  none to place), then the interval. */
const clicksPerRound = (rootCount: number, rootGiven: boolean) => (rootCount > 0 && !rootGiven ? 1 : 0) + 1;

function buildState({
  rootPositions,
  intervalPositions,
  anchor,
  rootGiven,
  foundIntervalKey,
  lastClick,
  deadEnd,
  correctClicks,
  bankedTotal,
  mistakeCount,
  solvedRounds,
}: BuildArgs): IntervalClickState {
  // A window with no root at all (unknown note name) has nothing to place, so
  // the round opens on step 2 rather than deadlocking on step 1.
  const hasRoots = rootPositions.length > 0;
  const rootDone = !hasRoots || anchor !== null;
  const roundTotal = clicksPerRound(rootPositions.length, rootGiven);
  const roundFound = (anchor && !rootGiven ? 1 : 0) + (foundIntervalKey ? 1 : 0);

  // Graded across every prompt rotated through this session, not just the current
  // one: correct clicks over the clicks the session asked for (one or two per
  // finished prompt) plus every wrong click. Both halves matter — skipping rounds
  // leaves asked-for clicks unanswered, and brute-forcing the board inflates the
  // denominator, so neither route reaches a good grade.
  //
  // The round still on the board counts only the clicks already given: when the
  // exercise clock runs out mid-round it was the clock that cut it off, not the
  // player, and counting its open clicks failed clean exams by a hair. A round
  // that runs out by itself is banked in full on rotation, so it still counts.
  const cumulativeTotal = bankedTotal + roundFound + mistakeCount;

  return {
    phase: rootDone ? "interval" : "root",
    rootPositions,
    intervalPositions,
    anchor,
    rootGiven,
    foundRootKeys: anchor ? [keyOf(anchor)] : [],
    foundIntervalKeys: foundIntervalKey ? [foundIntervalKey] : [],
    lastClick,
    deadEnd,
    gameState: {
      // The streak runs across rounds, not inside one: at two clicks a round the
      // multiplier would never leave 1× if it reset on every prompt.
      score: scoreForFoundCount(correctClicks),
      combo: correctClicks,
      multiplier: multiplierForFoundCount(correctClicks),
    },
    accuracy: cumulativeTotal > 0 ? Math.round((correctClicks / cumulativeTotal) * 100) : 0,
    maxPossibleScore: scoreForFoundCount(correctClicks + (roundTotal - roundFound)),
    maxCombo: correctClicks,
    mistakeCount,
    correctClicks,
    solvedRounds,
    complete: rootDone && foundIntervalKey !== null,
  };
}

export interface IntervalClickControls {
  state: IntervalClickState;
  /** Register a click on a fretboard cell — scored against whichever step is active. */
  registerClick: (string: number, fret: number) => void;
}

/**
 * The interval drill's answer tracking. Step 1 asks for the ROOT — any one of
 * its positions in the window, the player's pick — and step 2, which opens on
 * that click, asks for the note exactly the prompted interval above it, within a
 * hand's reach. The same note name an octave away or below the root doesn't
 * count: that is a different interval. The answer's name is never shown;
 * working it out IS the exercise.
 *
 * A root the interval can't be played from inside the window (the shape runs
 * off its edge) is not placed and costs nothing: the player is asked to pick
 * another one rather than being left with no answer to find.
 *
 * With `givenAnchor` the game has already placed the root and the round is
 * step 2 alone, one click.
 */
export function useIntervalClickHunt(
  rootNote: string,
  intervalNote: string,
  startFret: number,
  endFret: number,
  strings: number[] | undefined,
  /** Identity of the run. A new value (restart, next exercise) starts the score,
   *  accuracy and mistakes over from zero instead of banking onto the last run. */
  runKey: string | number = 0,
  /** Whether the session's clock runs. A find is timed from when it was last
   *  started, so the wait at the Start gate isn't counted into the first one. */
  isRunning = true,
  /** The root the game placed for this round, when the drill places it. */
  givenAnchor: ClickTarget | null = null,
): IntervalClickControls {
  const runKeyRef = useRef(runKey);
  const stringsKey = strings ? strings.join(",") : "all";
  const anchorKey = givenAnchor ? keyOf(givenAnchor) : "";
  const promptKey = `${rootNote}>${intervalNote}|${startFret}-${endFret}|${stringsKey}|${anchorKey}`;
  const semitones = semitonesBetween(rootNote, intervalNote);

  /** The round as it opens: who has placed what, and what step 2 accepts. */
  const openRound = () => {
    const window = { startFret, endFret };
    const allTargets = computeClickTargets(intervalNote, startFret, endFret, strings);
    if (givenAnchor) {
      const shapes = shapeTargets(givenAnchor, semitones, window, strings);
      // A placed root always has a shape (pickGivenRoot); the fallback only keeps
      // a malformed prompt answerable.
      return { roots: [givenAnchor], anchor: givenAnchor, accepted: shapes.length > 0 ? shapes : allTargets };
    }
    const roots = computeClickTargets(rootNote, startFret, endFret, strings);
    // Step 2 has no answers until a root is placed — unless there is no root to
    // place at all, in which case the round opens on every position of the answer.
    return { roots, anchor: null, accepted: roots.length > 0 ? [] : allTargets };
  };

  const [initial] = useState(openRound);
  const rootsRef = useRef<ClickTarget[]>(initial.roots);
  const anchorRef = useRef<ClickTarget | null>(initial.anchor);
  const rootGivenRef = useRef(givenAnchor !== null);
  const acceptedRef = useRef<ClickTarget[]>(initial.accepted);
  const foundIntervalRef = useRef<string | null>(null);
  const hitIdRef = useRef(0);
  const correctClicksRef = useRef(0);
  const firstPromptRef = useRef(true);
  const bankedTotalRef = useRef(0);
  // Never cleared on rotation — an exam's mistake limit has to see every wrong
  // click since the exam started, not just the current prompt's.
  const mistakeCountRef = useRef(0);
  const solvedRoundsRef = useRef(0);
  // When the current STEP started, so each correct click can report how long it
  // took. Set for real by the retarget effect below (which also runs on mount) —
  // 0 here is just a placeholder so nothing calls Date.now() during render.
  const stepStartRef = useRef(0);

  const [state, setState] = useState<IntervalClickState>(() =>
    buildState({
      rootPositions: initial.roots,
      intervalPositions: initial.accepted,
      anchor: initial.anchor,
      rootGiven: givenAnchor !== null,
      foundIntervalKey: null,
      lastClick: null,
      deadEnd: null,
      correctClicks: 0,
      bankedTotal: 0,
      mistakeCount: 0,
      solvedRounds: 0,
    }),
  );

  // Fresh prompt: bank the finishing round's asked-for clicks first (skipping the
  // initial mount), then start over on the new root/interval pair.
  useEffect(() => {
    const isNewRun = runKeyRef.current !== runKey;
    runKeyRef.current = runKey;
    if (isNewRun) {
      correctClicksRef.current = 0;
      bankedTotalRef.current = 0;
      mistakeCountRef.current = 0;
      solvedRoundsRef.current = 0;
    } else if (!firstPromptRef.current) {
      bankedTotalRef.current += clicksPerRound(rootsRef.current.length, rootGivenRef.current);
    }
    firstPromptRef.current = false;
    const round = openRound();
    rootsRef.current = round.roots;
    anchorRef.current = round.anchor;
    rootGivenRef.current = givenAnchor !== null;
    acceptedRef.current = round.accepted;
    foundIntervalRef.current = null;
    hitIdRef.current = 0;
    stepStartRef.current = Date.now();
    setState(
      buildState({
        rootPositions: round.roots,
        intervalPositions: round.accepted,
        anchor: round.anchor,
        rootGiven: rootGivenRef.current,
        foundIntervalKey: null,
        lastClick: null,
        deadEnd: null,
        correctClicks: correctClicksRef.current,
        bankedTotal: bankedTotalRef.current,
        mistakeCount: mistakeCountRef.current,
        solvedRounds: solvedRoundsRef.current,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptKey, runKey]);

  useEffect(() => {
    if (isRunning) stepStartRef.current = Date.now();
  }, [isRunning]);

  const semitonesRef = useRef(semitones);
  const windowRef = useRef({ startFret, endFret, strings });
  useEffect(() => {
    semitonesRef.current = semitones;
    windowRef.current = { startFret, endFret, strings };
  });

  const registerClick = useCallback((string: number, fret: number) => {
    // Round already solved — the panel is on its way to the next prompt, and
    // stray taps in the meantime must not be graded either way.
    if (foundIntervalRef.current !== null) return;

    const anchor = anchorRef.current;
    const rootDone = anchor !== null || rootsRef.current.length === 0;
    const key = `${string}-${fret}`;

    // Tapping the placed root again during step 2 is obviously not an attempt at
    // the interval — it stays marked on the board — so it costs nothing.
    if (anchor && key === keyOf(anchor)) return;

    hitIdRef.current++;
    let elapsedSeconds: number | undefined;
    let correct = false;

    if (!rootDone) {
      const placed = rootsRef.current.find((p) => p.string === string && p.fret === fret);
      if (placed) {
        const { startFret: from, endFret: to, strings: live } = windowRef.current;
        const shapes = shapeTargets(placed, semitonesRef.current, { startFret: from, endFret: to }, live);
        if (shapes.length === 0) {
          // The right note, but the interval above it runs off the window: not a
          // mistake, just a spot to move away from.
          setState((prev) => ({ ...prev, lastClick: null, deadEnd: { string, fret, id: hitIdRef.current } }));
          return;
        }
        correct = true;
        elapsedSeconds = (Date.now() - stepStartRef.current) / 1000;
        anchorRef.current = placed;
        // The interval is measured from the spot just picked, so step 2's answers
        // only exist once there is a root to measure from.
        acceptedRef.current = shapes;
        // Step 2 opens here — restart the clock so its find time is measured from
        // when it actually became answerable.
        stepStartRef.current = Date.now();
      }
    } else if (acceptedRef.current.some((p) => p.string === string && p.fret === fret)) {
      correct = true;
      elapsedSeconds = (Date.now() - stepStartRef.current) / 1000;
      foundIntervalRef.current = key;
      solvedRoundsRef.current += 1;
    }

    if (correct) correctClicksRef.current += 1;
    else mistakeCountRef.current += 1;

    setState(
      buildState({
        rootPositions: rootsRef.current,
        intervalPositions: acceptedRef.current,
        anchor: anchorRef.current,
        rootGiven: rootGivenRef.current,
        foundIntervalKey: foundIntervalRef.current,
        lastClick: { string, fret, correct, id: hitIdRef.current, elapsedSeconds },
        deadEnd: null,
        correctClicks: correctClicksRef.current,
        bankedTotal: bankedTotalRef.current,
        mistakeCount: mistakeCountRef.current,
        solvedRounds: solvedRoundsRef.current,
      }),
    );
  }, []);

  return { state, registerClick };
}
