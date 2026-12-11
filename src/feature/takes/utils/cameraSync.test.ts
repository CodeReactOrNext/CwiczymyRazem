import { describe, expect, it } from "vitest";

import {
  appendToEnvelope,
  CAMERA_MIN_HOLD_MS,
  cameraHoldMs,
  createEnvelope,
  findOnsets,
  frameMotion,
  guitarTransitFor,
  hitFrame,
  recentLevel,
  summarizeDelays,
} from "./cameraSync";

const RATE = 48_000;

/** Interleaved stereo: low noise, with a sharp decaying attack at each of `hitsMs` (ms from the start). */
function guitar(durationMs: number, hitsMs: number[]): Float32Array {
  const frames = Math.round((durationMs / 1000) * RATE);
  const pcm = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    const ms = (i / RATE) * 1000;
    let value = 0.002 * Math.sin(i * 0.37);
    for (const hit of hitsMs) {
      if (ms >= hit) value += 0.6 * Math.exp(-(ms - hit) / 40) * Math.sin(i * 0.05);
    }
    pcm[i * 2] = value;
    pcm[i * 2 + 1] = value;
  }
  return pcm;
}

/** Feeds `pcm` in batches the size the engine sends, as if it started at `startMs`. */
function feed(pcm: Float32Array, startMs: number) {
  const env = createEnvelope();
  const batch = 2048;
  const frames = pcm.length / 2;
  for (let at = 0; at < frames; at += batch) {
    const end = Math.min(frames, at + batch);
    appendToEnvelope(env, pcm.subarray(at * 2, end * 2), RATE, startMs + (end / RATE) * 1000);
  }
  return env;
}

describe("findOnsets", () => {
  it("finds each hit to the millisecond, on the wall clock", () => {
    const start = 1_000_000;
    const env = feed(guitar(4000, [500, 1500, 2500, 3500]), start);
    const onsets = findOnsets(env);
    expect(onsets).toHaveLength(4);
    [500, 1500, 2500, 3500].forEach((hit, i) => expect(Math.abs(onsets[i] - (start + hit))).toBeLessThanOrEqual(2));
  });

  it("hears nothing in noise alone", () => {
    expect(findOnsets(feed(guitar(2000, []), 0))).toEqual([]);
  });

  it("takes a hit that rings on for one hit, not several", () => {
    expect(findOnsets(feed(guitar(1500, [400]), 0))).toHaveLength(1);
  });
});

describe("recentLevel", () => {
  it("is the loudest of the last stretch", () => {
    const env = createEnvelope();
    env.startMs = 0;
    env.peaks = [0.9, ...new Array(200).fill(0.1)];
    expect(recentLevel(env, 120)).toBeCloseTo(0.1);
    expect(recentLevel(env, 500)).toBeCloseTo(0.9);
  });
});

describe("frameMotion", () => {
  it("is zero for the same picture and for the first one", () => {
    const frame = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    expect(frameMotion(null, frame)).toBe(0);
    expect(frameMotion(frame, frame)).toBe(0);
  });

  it("grows with the change in brightness", () => {
    const dark = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    const grey = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
    const white = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]);
    expect(frameMotion(dark, grey)).toBeCloseTo(100);
    expect(frameMotion(dark, white)).toBeGreaterThan(frameMotion(dark, grey));
  });
});

describe("hitFrame", () => {
  const onset = 10_000;
  /** 60 fps frames from 100 ms before the onset to 500 ms after, with one burst of movement. */
  const frames = (burstAtMs: number) =>
    Array.from({ length: 36 }, (_, i) => {
      const stampMs = onset - 100 + i * (1000 / 60);
      return { stampMs, motion: Math.abs(stampMs - (onset + burstAtMs)) < 9 ? 40 : 3 };
    });

  it("is the frame that moves most after the hit", () => {
    const found = hitFrame(onset, frames(130));
    expect(found).not.toBeNull();
    expect(Math.abs((found?.stampMs ?? 0) - (onset + 130))).toBeLessThan(9);
  });

  it("ignores movement before the camera could have seen the hit", () => {
    expect(hitFrame(onset, frames(-90))).toBeNull();
  });

  it("is nothing when the picture barely moves", () => {
    const still = Array.from({ length: 30 }, (_, i) => ({ stampMs: onset + i * 16, motion: 3 + (i % 2) * 0.5 }));
    expect(hitFrame(onset, still)).toBeNull();
  });
});

describe("summarizeDelays", () => {
  it("takes the median and the spread", () => {
    expect(summarizeDelays([131, 135, 133, 136])).toEqual({ delayMs: 134, spreadMs: 5 });
    expect(summarizeDelays([120, 300, 125])).toEqual({ delayMs: 125, spreadMs: 180 });
  });

  it("is nothing without hits", () => {
    expect(summarizeDelays([])).toBeNull();
  });
});

describe("guitarTransitFor and cameraHoldMs", () => {
  it("keeps the usual schedule for a camera faster than it", () => {
    expect(guitarTransitFor(250, 130)).toBe(250);
    expect(cameraHoldMs(250, 130)).toBe(120);
  });

  it("plays the guitar later for a camera later than the schedule", () => {
    const transit = guitarTransitFor(250, 300);
    expect(transit).toBe(300 + CAMERA_MIN_HOLD_MS);
    expect(cameraHoldMs(transit, 300)).toBe(CAMERA_MIN_HOLD_MS);
  });

  it("leaves the schedule alone without a camera", () => {
    expect(guitarTransitFor(250, null)).toBe(250);
  });
});
