import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import type { ParsedGp } from "feature/songs/services/gp5Parser.service";

/**
 * A band for the tests: a tab of eighth notes in 4/4 and a recording of it
 * whose tempo the test chooses beat by beat, rendered at 16 kHz with a kick,
 * a snare, hats and a plucked note on every eighth. Deterministic.
 */

export const SYNTH_RATE = 16000;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function synthTab(
  bars: number,
  tempo = 120,
  extra?: (bar: number) => Partial<TablatureMeasure>,
): ParsedGp {
  const measures: TablatureMeasure[] = [];
  for (let bar = 0; bar < bars; bar++) {
    measures.push({
      timeSignature: [4, 4],
      beats: Array.from({ length: 8 }, (_, i) => ({
        duration: 0.5,
        notes: [{ string: 6, fret: i % 3 === 0 ? 0 : 3 }],
      })),
      ...(extra?.(bar) ?? {}),
    });
  }
  return {
    tempo,
    tracks: [
      { name: "Guitar", trackType: "guitar", pan: 0, stringCount: 6, measures },
    ],
  } as ParsedGp;
}

/** Seconds of every quarter note from `startSec`, one tempo per beat. */
export function beatTimes(startSec: number, bpmPerBeat: number[]): number[] {
  const out = [startSec];
  for (const bpm of bpmPerBeat) out.push(out[out.length - 1] + 60 / bpm);
  return out;
}

export function secAtBeat(times: number[], beat: number): number {
  const i = Math.min(times.length - 2, Math.max(0, Math.floor(beat)));
  return times[i] + (beat - i) * (times[i + 1] - times[i]);
}

/** Renders the band. `silentFromBeat` ends the hits there (a held last chord). */
export function synthRecording(
  times: number[],
  options: { tail?: number; silentFromBeat?: number } = {},
): Float32Array {
  const random = rng(11);
  const end = times[times.length - 1] + (options.tail ?? 1.5);
  const out = new Float32Array(Math.ceil(end * SYNTH_RATE));
  const add = (
    at: number,
    render: (i: number, t: number) => number,
    dur: number,
    gain: number,
  ) => {
    const from = Math.round(at * SYNTH_RATE);
    const n = Math.floor(dur * SYNTH_RATE);
    for (let i = 0; i < n && from + i < out.length; i++)
      if (from + i >= 0) out[from + i] += render(i, i / SYNTH_RATE) * gain;
  };
  let phase = 0;
  const kick = (i: number, t: number) => {
    if (i === 0) phase = 0;
    phase += (2 * Math.PI * (45 + 80 * Math.exp(-t / 0.03))) / SYNTH_RATE;
    return Math.sin(phase) * Math.exp(-t / 0.12);
  };
  let last = 0;
  const noise = (tau: number) => (_i: number, t: number) => {
    const w = random() * 2 - 1;
    const v = w - last;
    last = w;
    return v * Math.exp(-t / tau);
  };
  const pluck = (hz: number) => (_i: number, t: number) =>
    (Math.sin(2 * Math.PI * hz * t) + 0.4 * Math.sin(4 * Math.PI * hz * t)) *
    Math.exp(-t / 0.15);

  const beats = times.length - 1;
  const silentFrom = options.silentFromBeat ?? Infinity;
  for (let k = 0; k < beats; k++) {
    if (k >= silentFrom) break;
    const at = times[k];
    if (k % 2 === 0) add(at, kick, 0.3, 0.6);
    else add(at, noise(0.06), 0.2, 0.45);
    for (const half of [0, 0.5]) {
      const t = secAtBeat(times, k + half);
      add(t, noise(0.02), 0.08, 0.15);
      add(t, pluck(half ? 196 : 82.4), 0.3, 0.25);
    }
  }
  if (Number.isFinite(silentFrom) && silentFrom < beats) {
    add(times[silentFrom], kick, 0.3, 0.7);
    add(times[silentFrom], pluck(82.4), 2.5, 0.3);
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++)
    out[i] = (out[i] / peak) * 0.9 + (random() * 2 - 1) * 0.001;
  return out;
}
