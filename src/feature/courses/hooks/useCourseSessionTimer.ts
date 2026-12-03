import { clockAfterIdle } from "feature/courses/utils/idleTime";
import { selectTimerData, updateTimerTime } from "feature/user/store/userSlice";
import useTimer from "hooks/useTimer";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppDispatch, useAppSelector } from "store/hooks";
import type { SkillsType } from "types/skillsTypes";

/** How long the screen may sit untouched, with nothing playing, before we ask. */
export const IDLE_AFTER_MS = 10 * 60 * 1000;
const IDLE_CHECK_MS = 15 * 1000;

interface UseCourseSessionTimerOptions {
  /** The category the course's time is logged under. */
  category: SkillsType;
  /**
   * Off for a lesson that plays in the system's own player: there the screen
   * is supposed to sit still.
   */
  idleCheck: boolean;
}

/**
 * The clock of a course session. It is the Free Timer's clock: the time lands
 * in the same store, under the course's category, and the report form picks it
 * up from there if the session is left unlogged. It runs for as long as the lesson screen is open, playing or
 * paused, because pausing to play the lick is the practice.
 *
 * To keep an abandoned screen from logging hours, ten minutes without a touch
 * and with nothing playing stops the clock and raises `isIdle`. The answer
 * decides what those minutes were: `resolveIdle(true)` counts them (and the
 * wait for the answer), `resolveIdle(false)` takes them back.
 *
 * A break is the player's own call: `pause()` stops the clock until
 * `resume()`, and nothing is asked while it is stopped.
 */
export const useCourseSessionTimer = ({ category, idleCheck }: UseCourseSessionTimerOptions) => {
  const dispatch = useAppDispatch();
  const { getTime, startTimer, stopTimer, setInitialStartTime, subscribe } = useTimer();
  const timerData = useAppSelector(selectTimerData);
  // Time already on the clock for this category (an unfinished Free Timer run)
  // stays there; the session adds to it.
  const [seedMs] = useState(() => timerData[category]);
  const [timeMs, setTimeMs] = useState(seedMs);

  const lastActivityRef = useRef(0);
  const [idle, setIdle] = useState<{ lastActivity: number; askedAt: number } | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    setInitialStartTime(seedMs);
    startTimer();
    return stopTimer;
  }, [seedMs, setInitialStartTime, startTimer, stopTimer]);

  // After the effect above, so its cleanup still has a listener for the final time.
  useEffect(
    () =>
      subscribe((time) => {
        setTimeMs(time);
        dispatch(updateTimerTime({ type: category, time }));
      }),
    [subscribe, dispatch, category],
  );

  /** Something is happening: a touch, or the video is playing. */
  const markActive = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    markActive();
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    events.forEach((name) => window.addEventListener(name, markActive, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, markActive));
  }, [markActive]);

  useEffect(() => {
    if (!idleCheck || idle || isPaused) return undefined;
    const interval = setInterval(() => {
      const lastActivity = lastActivityRef.current;
      if (Date.now() - lastActivity < IDLE_AFTER_MS) return;
      stopTimer();
      setIdle({ lastActivity, askedAt: Date.now() });
    }, IDLE_CHECK_MS);
    return () => clearInterval(interval);
  }, [idleCheck, idle, isPaused, stopTimer]);

  const resolveIdle = useCallback(
    (stillPracticing: boolean) => {
      if (!idle) return;
      setInitialStartTime(
        clockAfterIdle({
          clockMs: getTime(),
          lastActivity: idle.lastActivity,
          askedAt: idle.askedAt,
          answeredAt: Date.now(),
          floorMs: seedMs,
          stillPracticing,
        }),
      );
      markActive();
      startTimer();
      setIdle(null);
    },
    [idle, seedMs, getTime, setInitialStartTime, markActive, startTimer],
  );

  /** Stops the clock and returns what this category now holds, in ms. */
  const finish = useCallback(() => {
    stopTimer();
    return getTime();
  }, [stopTimer, getTime]);

  /** A break: the clock stops until `resume`. */
  const pause = useCallback(() => {
    stopTimer();
    setIsPaused(true);
  }, [stopTimer]);

  /** Starts the clock again after a break or after `finish`, when the player decides to keep going. */
  const resume = useCallback(() => {
    markActive();
    setIsPaused(false);
    startTimer();
  }, [markActive, startTimer]);

  return { timeMs, isIdle: idle !== null, isPaused, resolveIdle, markActive, finish, pause, resume };
};
