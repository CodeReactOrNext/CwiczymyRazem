/** An A–B loop: `b` is null while only its start is set. Seconds. */
export interface AbLoop {
  a: number;
  b: number | null;
}

/** The shortest loop worth repeating. */
export const MIN_LOOP_SEC = 0.5;

/**
 * Where the video should jump as the clock moves from `previous` to `current`
 * seconds, or null to let it play. Only crossing B sends it back, so a seek
 * past the loop by hand is left alone instead of being pulled back in.
 */
export const loopJump = (loop: AbLoop | null, previous: number, current: number): number | null => {
  if (!loop || loop.b === null) return null;
  return previous < loop.b && current >= loop.b ? loop.a : null;
};

/** Moves one end of a loop, keeping A before B and both inside the video. */
export const moveLoopPoint = (loop: AbLoop, point: "a" | "b", seconds: number, duration: number): AbLoop => {
  const end = duration > 0 ? duration : Number.POSITIVE_INFINITY;
  if (point === "a") {
    const limit = loop.b === null ? end : loop.b - MIN_LOOP_SEC;
    return { ...loop, a: Math.min(Math.max(seconds, 0), limit) };
  }
  return { ...loop, b: Math.max(Math.min(seconds, end), loop.a + MIN_LOOP_SEC) };
};
