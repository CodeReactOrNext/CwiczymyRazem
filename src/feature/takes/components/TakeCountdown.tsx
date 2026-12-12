import { CountInOverlay } from "feature/exercisePlan/views/PracticeSession/components/CountInOverlay";
import { playChime } from "lib/uiSounds/uiSounds";
import { useEffect } from "react";
import { createPortal } from "react-dom";

import { useSecondsLeft } from "../hooks/useTakeClock";
import { stopTake, TAKE_COUNTDOWN_MS } from "../services/takeController";
import { useTakeStore } from "../store/takeStore";

/** A short tick per second: the countdown can be heard with the eyes on the guitar. */
const TICK = [{ freq: 880, at: 0, length: 0.12 }];
const TICK_GAIN = 0.06;

/**
 * 3, 2, 1 before a take begins — the session's own count-in, a second a
 * number. Clicks go through it; Escape or the Rec key call it off. Gone before
 * the take starts, so it is never in the picture.
 */
export function TakeCountdown() {
  const counting = useTakeStore((state) => state.status === "countdown");
  const endsAt = useTakeStore((state) => state.countdownEndsAt);
  const left = useSecondsLeft(counting ? endsAt : null, TAKE_COUNTDOWN_MS / 1000);

  useEffect(() => {
    if (left > 0) playChime(TICK, TICK_GAIN);
  }, [left]);

  useEffect(() => {
    if (!counting) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") void stopTake();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [counting]);

  if (!counting || typeof document === "undefined") return null;
  return createPortal(
    <div className='pointer-events-none fixed inset-0 z-[99999999]'>
      <CountInOverlay count={left} bpm={60} />
    </div>,
    document.body,
  );
}
