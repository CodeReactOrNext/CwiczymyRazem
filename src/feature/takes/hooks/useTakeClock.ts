import { useEffect, useState } from "react";

/** Ticks every `everyMs` while `on`, for a clock drawn from Date.now(). */
function useNow(on: boolean, everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, everyMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [on, everyMs]);
  return now;
}

/** Seconds since `startedAt`, ticking while it is set. */
export function useElapsedSeconds(startedAt: number | null) {
  const now = useNow(startedAt !== null, 500);
  return startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
}

/**
 * Whole seconds left until `endsAt` (3, 2, 1), or 0 when it is not set or has
 * passed. Never more than `longest`: the clock can be a moment old when the
 * countdown starts.
 */
export function useSecondsLeft(endsAt: number | null, longest: number) {
  const now = useNow(endsAt !== null, 100);
  return endsAt === null ? 0 : Math.max(0, Math.min(longest, Math.ceil((endsAt - now) / 1000)));
}

export function formatClock(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
