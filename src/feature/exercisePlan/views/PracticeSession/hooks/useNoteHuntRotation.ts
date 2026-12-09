import { useCallback, useEffect, useRef, useState } from "react";

import type { Exercise, HuntPrompt } from "../../../types/exercise.types";
import { isClickAnsweredMode } from "../../../utils/huntModes";
import { examClickRotateSeconds } from "../helpers/clickExamGrade";
import { computeClickTargets } from "../helpers/clickTargets";

export interface HuntTarget {
  goal: string;
  prompt?: HuntPrompt;
  region?: { startFret: number; endFret: number };
  strings?: number[];
}

/**
 * Where the metronome is, for hunts that change on the bar line. Both values come
 * straight off the running click, so the drill and the click can't drift: the bar
 * number is recomputed from the anchor every poll rather than counted up.
 */
export interface HuntBarClock {
  /** Wall-clock ms of the click's first beat — null whenever it isn't running. */
  startTime: number | null;
  /** One bar in ms at the tempo (and speed multiplier) actually being played. */
  msPerBar: number;
}

/** How the round on screen ended — held until the next target comes up. */
export interface HuntRoundEnd {
  kind: "solved" | "timeUp";
  /** Seconds the round took. */
  seconds: number;
}

export interface NoteHuntRotation {
  /** Current target (note/chord + optional prompt/region), or null when not a rotating hunt. */
  target: HuntTarget | null;
  /** Seconds until the target rotates, or null when not a rotating hunt. */
  secondsLeft: number | null;
  /** Length of one round in seconds — what `secondsLeft` counts down from, so a
   *  countdown bar knows how full to start. Null when there is no countdown. */
  secondsTotal: number | null;
  /** Manually advance to the next target now (for players not using pitch detection). */
  advance: () => void;
  /** Set while a round that ends on a verdict (noteHuntConfig.roundVerdict)
   *  waits for `advance`. A round played on the guitar holds the session's
   *  clock meanwhile; a click-answered one, scored on a leaderboard, doesn't. */
  roundEnd: HuntRoundEnd | null;
  /** Rounds solved in a row; a missed or skipped one ends it. */
  streak: number;
  resetStreak: () => void;
}

// Once the player has fully solved the current goal, fast-forward the countdown
// to at most this many seconds so it advances to the next target quickly.
const SOLVED_FASTFORWARD_SECONDS = 3;

// "advanceOn: solved" pacing. The hold lets the reveal land before the next
// target replaces it; the settle window keeps the guard closed a beat longer,
// because `solvedRef` only goes false once the provider has re-rendered on the
// new target — polling inside that gap would read the old `true` and skip the
// fresh target instantly.
const SOLVED_POLL_MS = 250;
const SOLVED_HOLD_MS = 1500;
const SOLVED_SETTLE_MS = 600;

// A countdown hunt the mic has heard in full moves on almost at once: polled
// often, held just long enough for the last found mark to be seen.
const HEARD_POLL_MS = 100;
const HEARD_HOLD_MS = 350;

// How often the bar-locked pacing checks the clock. Fine enough that a change
// lands within a fraction of a beat of the bar line at any playable tempo.
const BAR_POLL_MS = 60;

/**
 * Drives a rotating hunt (Random/Chromatic/Region Note Hunt, Interval Hunt, Build
 * the Chord): every `noteHuntConfig.rotateSeconds` it rolls a fresh target via the
 * exercise's `rollHuntTarget()` and restarts the countdown. The target lives in
 * React state here — NOT read from a getter on the exercise — so it survives the
 * object spreads that exercises go through (e.g. exercisesAgregat) and always
 * re-renders consumers when it changes.
 *
 * Only ticks while the session is playing (pausing freezes the timer). When
 * `solvedRef.current` goes true on a hunt answered on the guitar, the next
 * target comes up within half a second; the ~3s clamp on the countdown is the
 * fallback for the click-answered ones.
 *
 * `noteHuntConfig.advanceOn: "solved"` swaps the countdown for the opposite
 * pacing: the target holds until it is answered and only then moves on, with no
 * timer shown at all. Drills that are races keep the clock; drills a beginner is
 * meant to reason their way through shouldn't cut them off mid-thought.
 */
export function useNoteHuntRotation(
  exercise: Exercise,
  isPlaying: boolean,
  solvedRef?: React.MutableRefObject<boolean>,
  isExamMode = false,
  barClock?: HuntBarClock,
  /** False once the exercise's own clock is down — the last round just rotates. */
  verdictAllowed = true,
): NoteHuntRotation {
  const configuredRotateSeconds = exercise.noteHuntConfig?.rotateSeconds ?? 0;
  const huntMode = exercise.noteHuntConfig?.mode;
  const isExamClickHunt = isExamMode && isClickAnsweredMode(huntMode);
  const usesExamRounds = isExamClickHunt && configuredRotateSeconds > 0;
  // Drills that wait for an answer carry no countdown at all, so they are enabled
  // by the flag rather than by a rotation length they don't have.
  const waitsForAnswer = exercise.noteHuntConfig?.advanceOn === "solved";
  const enabled = (configuredRotateSeconds > 0 || waitsForAnswer) && typeof exercise.rollHuntTarget === "function";

  // An exam click round lasts as long as its target needs: the whole neck has
  // far more spots to find than one string. Counted over the same window and
  // strings the board is scored on (PracticeSession → NoteMatchingProvider).
  const fallbackStart = exercise.customGoalRegion?.startFret;
  const fallbackEnd = exercise.customGoalRegion?.endFret;
  const fallbackStringsKey = exercise.customGoalStrings?.join(",") ?? "";
  const secondsFor = useCallback(
    (next: HuntTarget | null): number => {
      if (!usesExamRounds) return configuredRotateSeconds;
      if (huntMode !== "click" || !next) return examClickRotateSeconds(huntMode);
      const strings = next.strings ?? (fallbackStringsKey ? fallbackStringsKey.split(",").map(Number) : undefined);
      const count = computeClickTargets(
        next.goal,
        next.region?.startFret ?? fallbackStart ?? 0,
        next.region?.endFret ?? fallbackEnd ?? 12,
        strings,
      ).length;
      return examClickRotateSeconds(huntMode, count);
    },
    [usesExamRounds, configuredRotateSeconds, huntMode, fallbackStart, fallbackEnd, fallbackStringsKey],
  );

  // Bar pacing only engages while the click is actually running. With it stopped
  // the drill falls back to `rotateSeconds`, so turning the metronome off slows
  // the changes down rather than freezing them.
  const everyBars = Math.max(1, exercise.noteHuntConfig?.advanceEveryBars ?? 1);
  const msPerChange = (barClock?.msPerBar ?? 0) * everyBars;
  const barStartTime = barClock?.startTime ?? null;
  const barLocked =
    enabled && exercise.noteHuntConfig?.advanceOn === "bar" && barStartTime !== null && msPerChange > 0;

  const countsDown = enabled && !waitsForAnswer && !barLocked;
  // Click-answered rounds keep their verdict in exams: it doesn't stop the clock.
  const isClickAnswered = isClickAnsweredMode(exercise.noteHuntConfig?.mode);
  const endsOnVerdict = countsDown && (!isExamMode || isClickAnswered) && verdictAllowed && !!exercise.noteHuntConfig?.roundVerdict;
  // Exam click rounds with no verdict of their own (the plain click drill) still
  // can't run out unanswered: the miss reads as "timeUp", which ends the exam
  // (PracticeSession). A solved round is moved on by its panel, as in practice.
  const failsUnanswered = countsDown && isExamClickHunt && verdictAllowed && !endsOnVerdict;

  const [roundEnd, setRoundEnd] = useState<HuntRoundEnd | null>(null);
  const [streak, setStreak] = useState(0);
  const resetStreak = useCallback(() => setStreak(0), []);
  // Until when `solvedRef` may still be the last target's (see SOLVED_SETTLE_MS).
  const settleUntilRef = useRef(0);
  // A poll can come round again before the verdict has rendered.
  const isRoundOverRef = useRef(false);
  const endRound = useCallback((kind: HuntRoundEnd["kind"], seconds: number) => {
    if (isRoundOverRef.current) return;
    isRoundOverRef.current = true;
    setRoundEnd({ kind, seconds });
    setStreak((count) => (kind === "solved" ? count + 1 : 0));
  }, []);

  // Fresh ref to the roll fn so the interval/advance never hold a stale closure.
  const rollRef = useRef(exercise.rollHuntTarget);
  useEffect(() => { rollRef.current = exercise.rollHuntTarget; });

  const [target, setTarget] = useState<HuntTarget | null>(() =>
    enabled && exercise.rollHuntTarget ? exercise.rollHuntTarget() : null,
  );
  // Length of the round on screen: a ref for the ticking clock, state for render.
  const [roundSeconds, setRoundSeconds] = useState(() => secondsFor(target));
  const roundSecondsRef = useRef(roundSeconds);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(countsDown ? roundSeconds : null);
  const secondsRef = useRef(roundSeconds);
  // Whole seconds the round on screen has run. `secondsRef` can be cut short for
  // a solved goal; this is the time the round really has left if it turns out
  // not to be solved after all.
  const roundElapsedRef = useRef(0);

  /** Puts `next` up with its own full clock; returns that round's length. */
  const startRound = useCallback(
    (next: HuntTarget | null): number => {
      const seconds = secondsFor(next);
      setTarget(next);
      roundSecondsRef.current = seconds;
      setRoundSeconds(seconds);
      secondsRef.current = seconds;
      roundElapsedRef.current = 0;
      return seconds;
    },
    [secondsFor],
  );

  // Re-roll + restart the countdown when a NEW exercise is entered (skip the very
  // first run — the initial target already came from the useState initializer).
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const seconds = startRound(enabled ? rollRef.current!() : null);
    setSecondsLeft(countsDown ? seconds : null);
    isRoundOverRef.current = false;
    setRoundEnd(null);
    setStreak(0);
  }, [exercise.id, enabled, countsDown, startRound]);

  // Jump to a fresh target immediately and restart the countdown.
  const advance = useCallback(() => {
    if (!enabled) return;
    const seconds = startRound(rollRef.current!());
    setSecondsLeft(countsDown ? seconds : null);
    settleUntilRef.current = Date.now() + SOLVED_SETTLE_MS;
    // Leaving a round that has no verdict yet is a skip.
    if (!roundEnd) setStreak(0);
    isRoundOverRef.current = false;
    setRoundEnd(null);
  }, [enabled, countsDown, startRound, roundEnd]);

  const isRoundOver = roundEnd !== null;
  useEffect(() => {
    if (!countsDown || !isPlaying || isRoundOver) return;
    const id = setInterval(() => {
      const solved = !!solvedRef?.current;
      // Cut short below for a solved goal, and that goal no longer reads as
      // solved: the round gets its time back before anything asks whether it ran out.
      const realSecondsLeft = roundSecondsRef.current - roundElapsedRef.current;
      if (!solved && secondsRef.current < realSecondsLeft) secondsRef.current = realSecondsLeft;
      if (endsOnVerdict && secondsRef.current <= 1) {
        secondsRef.current = 0;
        setSecondsLeft(0);
        endRound("timeUp", roundSecondsRef.current);
        return;
      }
      if (failsUnanswered && secondsRef.current <= 1 && !solved) {
        secondsRef.current = 0;
        setSecondsLeft(0);
        endRound("timeUp", roundSecondsRef.current);
        return;
      }
      // Goal complete → hurry to the next target. Not off the answer to the last
      // one: `solvedRef` only reads the new target once the provider has
      // re-rendered on it, and a tick inside that gap cut a fresh exam round from
      // 10 s to 2, which then ran out as unanswered and failed the exam. A gap
      // longer than the settle window (a slow phone) is what the time given back
      // above is for.
      if (!endsOnVerdict && solved && Date.now() >= settleUntilRef.current && secondsRef.current > SOLVED_FASTFORWARD_SECONDS) {
        secondsRef.current = SOLVED_FASTFORWARD_SECONDS;
      }
      if (secondsRef.current <= 1) {
        startRound(rollRef.current!()); // new target object → always re-renders
        settleUntilRef.current = Date.now() + SOLVED_SETTLE_MS;
      } else {
        secondsRef.current -= 1;
        roundElapsedRef.current += 1;
      }
      setSecondsLeft(secondsRef.current);
    }, 1000);
    return () => clearInterval(id);
  }, [countsDown, isPlaying, isRoundOver, endsOnVerdict, failsUnanswered, endRound, startRound, solvedRef]);

  // Bar-locked pacing: the change lands on the bar line, and the countdown shows
  // the time left in the current group of bars.
  //
  // The group index is recomputed from the click's own anchor on every poll
  // rather than counted up on each change, so a slow tick, a paused tab or a
  // tempo change can never leave the drill a bar behind the click it is supposed
  // to be following.
  const barGroupRef = useRef<number | null>(null);
  useEffect(() => {
    if (!barLocked || !isPlaying || barStartTime === null) { barGroupRef.current = null; return; }
    const readClock = () => {
      const elapsed = Date.now() - barStartTime;
      if (elapsed < 0) return; // click scheduled but not sounding yet
      const group = Math.floor(elapsed / msPerChange);
      // First read after the click starts adopts the bar it starts on, so the
      // target doesn't jump the moment the drill picks the clock up.
      if (barGroupRef.current !== null && group !== barGroupRef.current) {
        setTarget(rollRef.current!());
      }
      barGroupRef.current = group;
      setSecondsLeft(Math.ceil((msPerChange - (elapsed % msPerChange)) / 1000));
    };
    readClock();
    const id = setInterval(readClock, BAR_POLL_MS);
    return () => clearInterval(id);
  }, [barLocked, isPlaying, barStartTime, msPerChange]);

  // Wait-for-answer pacing: nothing moves until the goal is solved, then the next
  // target comes up after a beat. Polled rather than subscribed because
  // `solvedRef` is a ref and never re-renders — the same reason the countdown
  // above reads it on a tick.
  const advanceRef = useRef(advance);
  useEffect(() => { advanceRef.current = advance; });
  useEffect(() => {
    if (!enabled || !waitsForAnswer || !isPlaying) return;
    let hold: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      if (hold || !solvedRef?.current) return;
      hold = setTimeout(() => {
        advanceRef.current();
        setTimeout(() => { hold = undefined; }, SOLVED_SETTLE_MS);
      }, SOLVED_HOLD_MS);
    }, SOLVED_POLL_MS);
    return () => { clearInterval(id); if (hold) clearTimeout(hold); };
  }, [enabled, waitsForAnswer, isPlaying, solvedRef]);

  // Countdown hunts answered on the guitar: once the mic has heard the whole
  // goal there is nothing left to wait for, so the next target comes up at once
  // instead of sitting out what is left of the clock. Click-answered hunts are
  // left alone — their panel already moves on by itself — unless they end on a
  // verdict, which then waits for its own time.
  const advancesWhenHeard = countsDown && (!isClickAnswered || endsOnVerdict);
  useEffect(() => {
    if (!advancesWhenHeard || !isPlaying || isRoundOver) return;
    if (endsOnVerdict) {
      const id = setInterval(() => {
        if (!solvedRef?.current || Date.now() < settleUntilRef.current) return;
        endRound("solved", Math.max(1, roundSecondsRef.current - secondsRef.current));
      }, HEARD_POLL_MS);
      return () => clearInterval(id);
    }
    let hold: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      if (hold || !solvedRef?.current) return;
      hold = setTimeout(() => {
        advanceRef.current();
        setTimeout(() => { hold = undefined; }, SOLVED_SETTLE_MS);
      }, HEARD_HOLD_MS);
    }, HEARD_POLL_MS);
    return () => { clearInterval(id); if (hold) clearTimeout(hold); };
  }, [advancesWhenHeard, isPlaying, isRoundOver, endsOnVerdict, endRound, solvedRef]);

  const secondsTotal = countsDown ? roundSeconds : barLocked ? Math.max(1, Math.ceil(msPerChange / 1000)) : null;

  return {
    target: enabled ? target : null,
    secondsLeft: enabled ? secondsLeft : null,
    secondsTotal: enabled ? secondsTotal : null,
    advance,
    roundEnd,
    streak,
    resetStreak,
  };
}
