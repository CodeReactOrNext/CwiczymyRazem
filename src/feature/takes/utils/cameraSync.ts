/**
 * How far a camera's picture runs behind the guitar, measured from a few hard
 * hits on muted strings: each one is a sharp attack in the sound and a burst
 * of movement in the picture.
 *
 * Everything here is on the wall clock (Date.now()): the guitar's batches are
 * stamped with it by the audio engine, and camera frames are put on it as they
 * arrive (see cameraStream.ts). The delay is measured against the moment the
 * guitar reached the engine — which is also what a video take schedules the
 * guitar from — so no latency figure reported by a driver is ever trusted.
 */

/** Width of one bin of the guitar's level, in ms. */
export const ENVELOPE_BIN_MS = 1;

/** The guitar's peak level, one bin per ms, from `startMs` on. */
export interface Envelope {
  startMs: number;
  peaks: number[];
}

export function createEnvelope(): Envelope {
  return { startMs: Number.NaN, peaks: [] };
}

/**
 * Adds a batch of guitar — interleaved stereo float32, as the engine sends it —
 * whose last frame reached the engine at `endWallMs`.
 */
export function appendToEnvelope(env: Envelope, pcm: Float32Array, sampleRate: number, endWallMs: number): void {
  const frames = pcm.length >> 1;
  if (frames === 0 || !(sampleRate > 0)) return;
  const batchStartMs = endWallMs - (frames / sampleRate) * 1000;
  if (Number.isNaN(env.startMs)) env.startMs = Math.floor(batchStartMs);
  const msPerFrame = 1000 / sampleRate;
  for (let i = 0; i < frames; i++) {
    const bin = Math.floor(batchStartMs + i * msPerFrame - env.startMs);
    if (bin < 0) continue;
    const level = Math.max(Math.abs(pcm[i * 2]), Math.abs(pcm[i * 2 + 1]));
    while (env.peaks.length <= bin) env.peaks.push(0);
    if (level > env.peaks[bin]) env.peaks[bin] = level;
  }
}

/** The loudest the guitar got over the last `ms` of the envelope, 0–1. */
export function recentLevel(env: Envelope, ms = 120): number {
  let peak = 0;
  for (let i = Math.max(0, env.peaks.length - ms); i < env.peaks.length; i++) peak = Math.max(peak, env.peaks[i]);
  return Math.min(1, peak);
}

/** Quietest an attack may be, whatever the noise under it. */
const ONSET_FLOOR = 0.02;
/** ...and how far it must stand above the noise. */
const ONSET_OVER_NOISE = 6;
/** How much louder than the moment before an attack has to be. */
const ONSET_JUMP = 4;
/** The moment before: this stretch, ending a few ms short of the attack. */
const ONSET_LOOKBACK_MS = 40;
const ONSET_LOOKBACK_GAP_MS = 4;
/** One hit rings for a while; nothing this soon after it is another. */
const ONSET_REFRACTORY_MS = 300;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

/** The attacks in the envelope, as wall-clock ms. */
export function findOnsets(env: Envelope): number[] {
  const { peaks } = env;
  if (peaks.length === 0) return [];
  // Mostly silence between a few hits: a low percentile is the noise.
  const noise = percentile(peaks, 0.3);
  const threshold = Math.max(ONSET_FLOOR, noise * ONSET_OVER_NOISE);
  const onsets: number[] = [];
  let last = -Infinity;
  for (let i = ONSET_LOOKBACK_MS; i < peaks.length; i++) {
    if (peaks[i] < threshold || i - last < ONSET_REFRACTORY_MS) continue;
    let sum = 0;
    const from = i - ONSET_LOOKBACK_MS;
    const to = i - ONSET_LOOKBACK_GAP_MS;
    for (let k = from; k < to; k++) sum += peaks[k];
    const before = sum / (to - from);
    if (peaks[i] < before * ONSET_JUMP) continue;
    onsets.push(env.startMs + i * ENVELOPE_BIN_MS);
    last = i;
  }
  return onsets;
}

/**
 * How much a frame differs from the one before: the mean change in brightness,
 * 0–255. Both are RGBA pixels of the same small size.
 */
export function frameMotion(previous: Uint8ClampedArray | null, current: Uint8ClampedArray): number {
  if (!previous || previous.length !== current.length || current.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < current.length; i += 4) {
    const now = current[i] * 2 + current[i + 1] * 5 + current[i + 2];
    const before = previous[i] * 2 + previous[i + 1] * 5 + previous[i + 2];
    sum += Math.abs(now - before) / 8;
  }
  return sum / (current.length / 4);
}

export interface FrameSample {
  /** When the frame arrived, on the wall clock. */
  stampMs: number;
  motion: number;
}

/** Where, after a hit is heard, its frame may turn up: a camera is never ahead, and rarely 350 ms behind. */
export const HIT_SEARCH_FROM_MS = -40;
export const HIT_SEARCH_TO_MS = 360;
/** A hit's movement has to stand out this far from the frames around it. */
const HIT_MOTION_CONTRAST = 1.8;

/**
 * The frame that shows the hit heard at `onsetMs`: the one with the most
 * movement in the window after it. Null when nothing in the window moves more
 * than the rest of it — the hand was out of the picture.
 */
export function hitFrame(onsetMs: number, frames: readonly FrameSample[]): FrameSample | null {
  const inWindow = frames.filter(
    (frame) => frame.stampMs >= onsetMs + HIT_SEARCH_FROM_MS && frame.stampMs <= onsetMs + HIT_SEARCH_TO_MS,
  );
  if (inWindow.length < 3) return null;
  let best = inWindow[0];
  for (const frame of inWindow) if (frame.motion > best.motion) best = frame;
  const typical = percentile(
    inWindow.map((frame) => frame.motion),
    0.5,
  );
  if (best.motion <= 0 || best.motion < typical * HIT_MOTION_CONTRAST) return null;
  return best;
}

export interface DelaySummary {
  /** The camera's delay behind the guitar, ms: the median of the hits. */
  delayMs: number;
  /** Between the earliest and the latest hit, ms. */
  spreadMs: number;
}

export function summarizeDelays(delays: readonly number[]): DelaySummary | null {
  if (delays.length === 0) return null;
  const sorted = [...delays].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { delayMs: Math.round(median), spreadMs: Math.round(sorted[sorted.length - 1] - sorted[0]) };
}

/** Least time a camera frame waits in a take, so one always waits for its sound. */
export const CAMERA_MIN_HOLD_MS = 20;

/**
 * How long after it reached the engine a take plays the guitar, when a camera
 * `cameraDelayMs` behind the guitar is in the picture: the usual time, or
 * longer when the camera is later still — its frames can only be held back,
 * never brought forward.
 */
export function guitarTransitFor(baseTransitMs: number, cameraDelayMs: number | null): number {
  if (cameraDelayMs === null || !Number.isFinite(cameraDelayMs)) return baseTransitMs;
  return Math.max(baseTransitMs, Math.round(cameraDelayMs + CAMERA_MIN_HOLD_MS));
}

/** How long a camera frame waits before it goes into the picture, so it lands with the guitar it shows. */
export function cameraHoldMs(transitMs: number, cameraDelayMs: number): number {
  return Math.max(0, transitMs - cameraDelayMs);
}
