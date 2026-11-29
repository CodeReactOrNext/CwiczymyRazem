/**
 * What the sync tool needs to know about a recording: where its hits are and
 * how loud it is along the way. Pure, so the worker and the tests share it.
 */

export interface Onset {
  /** Seconds into the recording. */
  t: number;
  /** 0–1, the loudest hit in the recording being 1. */
  s: number;
}

export interface WaveformPeaks {
  /** Seconds each value covers. */
  blockSec: number;
  peak: Float32Array;
  rms: Float32Array;
  /** The same, `COARSE` blocks at a time, for drawing the whole song. */
  coarsePeak: Float32Array;
  coarseRms: Float32Array;
}

export const COARSE = 16;

/** Sample rate the analysis runs at — plenty for finding hits. */
export const ANALYSIS_RATE = 16000;

/** Averages channels into one, in place in a fresh array. */
export function downmix(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const length = channels[0].length;
  const mono = new Float32Array(length);
  const gain = 1 / channels.length;
  for (const channel of channels) {
    for (let i = 0; i < length; i++) mono[i] += channel[i] * gain;
  }
  return mono;
}

/** Drops the rate by a whole factor, averaging each group (a crude low-pass). */
export function decimate(samples: Float32Array, factor: number): Float32Array {
  if (factor <= 1) return samples;
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const from = i * factor;
    for (let j = 0; j < factor; j++) sum += samples[from + j];
    out[i] = sum / factor;
  }
  return out;
}

export function buildPeaks(
  samples: Float32Array,
  sampleRate: number,
): WaveformPeaks {
  const block = Math.max(16, Math.round(sampleRate * 0.004));
  const count = Math.ceil(samples.length / block);
  const peak = new Float32Array(count);
  const rms = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const from = i * block;
    const to = Math.min(samples.length, from + block);
    let p = 0;
    let s = 0;
    for (let j = from; j < to; j++) {
      const v = samples[j] < 0 ? -samples[j] : samples[j];
      if (v > p) p = v;
      s += v * v;
    }
    peak[i] = p;
    rms[i] = Math.sqrt(s / Math.max(1, to - from));
  }
  // Loud masters and quiet demos should both fill the lane.
  let max = 0;
  for (let i = 0; i < count; i++) if (peak[i] > max) max = peak[i];
  if (max > 0) {
    for (let i = 0; i < count; i++) {
      peak[i] /= max;
      rms[i] /= max;
    }
  }
  const coarseCount = Math.ceil(count / COARSE);
  const coarsePeak = new Float32Array(coarseCount);
  const coarseRms = new Float32Array(coarseCount);
  for (let i = 0; i < count; i++) {
    const c = (i / COARSE) | 0;
    if (peak[i] > coarsePeak[c]) coarsePeak[c] = peak[i];
    if (rms[i] > coarseRms[c]) coarseRms[c] = rms[i];
  }
  return { blockSec: block / sampleRate, peak, rms, coarsePeak, coarseRms };
}

/**
 * Hits in the recording: moments where the energy jumps, measured in two
 * bands — the raw signal (kick, bass, a chord) and its first difference (the
 * snap of a snare, a pick, the hats).
 *
 * The window is four hops long and the rise is taken over two hops; the jump
 * peaks once a hit is well inside the window's leading edge, which is what the
 * time correction below accounts for (measured on synthetic hits: within 2 ms).
 */
export function detectOnsets(
  samples: Float32Array,
  sampleRate: number,
): Onset[] {
  const hop = Math.max(16, Math.round(sampleRate * 0.0058));
  const win = hop * 4;
  const frames = Math.floor((samples.length - win) / hop);
  if (frames < 8) return [];

  const hi = new Float32Array(frames);
  const lo = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const from = f * hop;
    let eHi = 0;
    let eLo = 0;
    for (let i = 1; i < win; i++) {
      const v = samples[from + i];
      const d = v - samples[from + i - 1];
      eHi += d * d;
      eLo += v * v;
    }
    hi[f] = Math.log10(eHi + 1e-7);
    lo[f] = Math.log10(eLo + 1e-7);
  }

  const odf = new Float32Array(frames);
  for (let f = 2; f < frames; f++) {
    odf[f] = Math.max(0, hi[f] - hi[f - 2]) + Math.max(0, lo[f] - lo[f - 2]);
  }

  // A running mean over ±20 frames, so a loud chorus doesn't swallow a quiet verse.
  const radius = 20;
  const prefix = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) prefix[f + 1] = prefix[f] + odf[f];

  const onsets: Onset[] = [];
  const minGap = 0.04;
  for (let f = 3; f < frames - 3; f++) {
    const v = odf[f];
    if (v < odf[f - 1] || v < odf[f + 1] || v < odf[f - 2] || v < odf[f + 2])
      continue;
    const a = Math.max(0, f - radius);
    const b = Math.min(frames, f + radius);
    const mean = (prefix[b] - prefix[a]) / (b - a);
    if (v < mean + 0.12) continue;
    const t = (f * hop + win - 1.5 * hop) / sampleRate;
    const last = onsets[onsets.length - 1];
    if (last && t - last.t < minGap) {
      if (v > last.s) {
        last.t = t;
        last.s = v;
      }
      continue;
    }
    onsets.push({ t, s: v });
  }

  let max = 0;
  for (const onset of onsets) if (onset.s > max) max = onset.s;
  if (max > 0) for (const onset of onsets) onset.s /= max;
  return onsets;
}

/** Index of the first onset at or after `t`. */
export function onsetIndexFrom(onsets: readonly Onset[], t: number): number {
  let lo = 0;
  let hi = onsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (onsets[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The hit nearest to `t`, if one is within `within` seconds. */
export function nearestOnset(
  onsets: readonly Onset[],
  t: number,
  within: number,
): Onset | null {
  const i = onsetIndexFrom(onsets, t);
  let best: Onset | null = null;
  for (let j = Math.max(0, i - 1); j <= Math.min(onsets.length - 1, i); j++) {
    const d = Math.abs(onsets[j].t - t);
    if (d <= within && (!best || d < Math.abs(best.t - t))) best = onsets[j];
  }
  return best;
}
