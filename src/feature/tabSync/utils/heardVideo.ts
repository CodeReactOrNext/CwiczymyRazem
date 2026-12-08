import type { Onset } from "./recordingFeatures";

/**
 * Puts what was heard of a video back on the video's own timeline.
 *
 * The sound comes in a little late and in chunks stamped with the audio clock;
 * the player says where the video is whenever it is asked. Between the two
 * there is one steady offset — until the video stalls to load, when it jumps.
 */

export interface HeardChunk {
  /** Audio clock at the chunk's first sample, in seconds. */
  t: number;
  samples: Float32Array;
}

export interface VideoReading {
  /** Audio clock when the video was asked. */
  t: number;
  /** Where the video said it was. */
  sec: number;
}

/** Readings this far either side say where the video is; enough for their shaking to cancel out. */
const WINDOW_SEC = 4;
/** A chunk with no reading this close came while the video stood still. */
const REACH_SEC = 0.5;
/** The offset only moves for a real jump: a seam in the sound would look like a hit. */
const JUMP_SEC = 0.02;

const median = (values: number[]) => {
  const sorted = values.sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** First reading at or after `t`. */
const readingFrom = (readings: readonly VideoReading[], t: number) => {
  let lo = 0;
  let hi = readings.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (readings[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

/**
 * One channel as long as the video, silent where nothing was heard.
 * `latencySec` is how long a sound the page makes takes to be heard here, so a
 * hit ends up where the tool's click has to be to sound with it.
 */
export function layOnVideo(
  chunks: readonly HeardChunk[],
  readings: readonly VideoReading[],
  {
    latencySec,
    durationSec,
    sampleRate,
  }: { latencySec: number; durationSec: number; sampleRate: number },
): Float32Array {
  const out = new Float32Array(
    Math.max(1, Math.round(durationSec * sampleRate)),
  );
  let offset: number | null = null;
  for (const chunk of chunks) {
    const made = chunk.t - latencySec;
    const at = readingFrom(readings, made);
    const near = [readings[at - 1], readings[at]].some(
      (reading) => reading && Math.abs(reading.t - made) <= REACH_SEC,
    );
    if (!near) continue;
    const around: number[] = [];
    for (
      let i = readingFrom(readings, made - WINDOW_SEC);
      i < readings.length && readings[i].t <= made + WINDOW_SEC;
      i++
    )
      around.push(readings[i].sec - readings[i].t);
    const now = median(around);
    if (offset === null || Math.abs(now - offset) > JUMP_SEC) offset = now;
    const start = Math.round((made + offset) * sampleRate);
    const from = Math.max(0, -start);
    const to = Math.min(chunk.samples.length, out.length - start);
    if (to > from) out.set(chunk.samples.subarray(from, to), start + from);
  }
  return out;
}

/**
 * Strengths measured against the song's strong hits instead of its strongest.
 * A video that cuts in from silence has one jump many times bigger than any
 * drum, and next to it the whole band counts as too quiet to judge.
 */
export function evenHits(onsets: readonly Onset[]): Onset[] {
  if (!onsets.length) return [];
  const strengths = onsets.map((onset) => onset.s).sort((a, b) => b - a);
  const strong = strengths[Math.floor(strengths.length * 0.05)] || 1;
  return onsets.map((onset) => ({
    t: onset.t,
    s: Math.min(1, onset.s / strong),
  }));
}

/** How much of the video was heard, 0–1, by the readings taken while it played. */
export function heardShare(
  readings: readonly VideoReading[],
  durationSec: number,
): number {
  if (!readings.length || !(durationSec > 0)) return 0;
  return (readings[readings.length - 1].sec - readings[0].sec) / durationSec;
}
