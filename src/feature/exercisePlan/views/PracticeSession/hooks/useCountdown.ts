import { useEffect, useState } from "react";

const TICK_MS = 200;

/** Whole seconds left until a moment on the wall clock, 0 once it is past. */
export function useCountdown(endsAt: number): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(interval);
  }, []);

  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}
