import type { useTimerInterface } from "hooks/useTimer";
import { useCallback, useEffect, useRef, useState } from "react";

import type { RestSetting } from "../../../types/exercise.types";
import { countRounds, nextRestAt, syncRoundsDone } from "../../../utils/rests";

interface UseRestCycleOptions {
  /** Null while the exercise on screen isn't played in rounds. */
  setting: RestSetting | null;
  exerciseId: string;
  durationSeconds: number;
  timer: useTimerInterface;
  /** The session's clock is running. */
  isPlaying: boolean;
  /** Stops the clock and the playback. */
  onRest: () => void;
  /** Starts both again, count-in included. */
  onResume: () => void;
}

/** Catches a round's end while the tab is in the background, where no frame runs. */
const BACKGROUND_CHECK_MS = 250;

/**
 * Plays an exercise in rounds: after every `playSeconds` of its clock the run
 * stops for `restSeconds` and carries on by itself. The rest is off the clock —
 * it is neither practice time nor part of the run's length.
 *
 * Starting the run by hand (Space, the strip's key) ends the rest early.
 */
export function useRestCycle({
  setting, exerciseId, durationSeconds, timer, isPlaying, onRest, onResume,
}: UseRestCycleOptions) {
  const playSeconds = setting?.playSeconds ?? null;
  const [roundsDone, setRoundsDone] = useState(0);
  const [rest, setRest] = useState<{ endsAt: number; exerciseId: string } | null>(null);
  // Playing again, on another exercise, or the rests switched off: it is over.
  if (rest && (isPlaying || playSeconds === null || rest.exerciseId !== exerciseId)) setRest(null);
  const endsAt = rest?.endsAt ?? null;

  const restAt = playSeconds !== null ? nextRestAt(roundsDone, playSeconds, durationSeconds) : null;

  /** Whether the tab has played up to the bar line the round ends on. Set by
   *  the session where it can cut the tab; without it the clock decides. */
  const barLineRef = useRef<(() => boolean) | null>(null);
  const actionsRef = useRef({ onRest, onResume });
  useEffect(() => { actionsRef.current = { onRest, onResume }; });

  // Playback started, or the rounds were set anew: where in them is the player?
  useEffect(() => {
    if (playSeconds === null || !isPlaying) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the clock, which only an effect may
    setRoundsDone((done) => syncRoundsDone(done, playSeconds, timer.getTime() / 1000));
  }, [isPlaying, playSeconds, exerciseId, timer]);

  const restSeconds = setting?.restSeconds ?? 0;
  useEffect(() => {
    if (!isPlaying || restAt === null) return undefined;
    let frame = 0;
    const check = () => {
      const isDue = barLineRef.current ? barLineRef.current() : timer.getTime() / 1000 >= restAt;
      if (!isDue) return false;
      barLineRef.current = null;
      setRoundsDone((done) => done + 1);
      setRest({ endsAt: Date.now() + restSeconds * 1000, exerciseId });
      actionsRef.current.onRest();
      return true;
    };
    let isOver = false;
    const run = () => { isOver ||= check(); };
    const onFrame = () => {
      run();
      if (!isOver) frame = requestAnimationFrame(onFrame);
    };
    const interval = setInterval(run, BACKGROUND_CHECK_MS);
    frame = requestAnimationFrame(onFrame);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
    };
  }, [isPlaying, restAt, restSeconds, exerciseId, timer]);

  const resume = useCallback(() => {
    setRest(null);
    actionsRef.current.onResume();
  }, []);

  useEffect(() => {
    if (endsAt === null) return undefined;
    const timeout = setTimeout(resume, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [endsAt, resume]);

  return {
    /** When the rest on screen ends (wall clock), null while there is none. */
    endsAt,
    /** The exercise's clock at which the next rest is due, in seconds. */
    restAt,
    barLineRef,
    /** Ends the rest now. */
    resume,
    /** The round that follows the rest, counted from 1. */
    nextRound: roundsDone + 1,
    rounds: playSeconds !== null ? countRounds(playSeconds, durationSeconds) : 1,
  };
}
