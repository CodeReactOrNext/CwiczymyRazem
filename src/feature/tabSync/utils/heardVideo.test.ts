import { describe, expect, it } from "vitest";

import {
  evenHits,
  type HeardChunk,
  heardShare,
  layOnVideo,
  type VideoReading,
} from "./heardVideo";

const RATE = 1000;
const CHUNK = 100;
const LATENCY = 0.13;
/** Audio clock when the video's 0:00 plays. */
const STARTED = 5;

/**
 * Twenty seconds of audio clock with a hit on every whole second of a video,
 * which stands still for `stall` seconds at its 8 s mark.
 */
const listen = (stall: number) => {
  const videoAt = (t: number) => {
    const played = t - STARTED;
    if (played < 0) return null;
    if (played <= 8) return played;
    return played < 8 + stall ? null : played - stall;
  };
  const chunks: HeardChunk[] = [];
  for (let c = 0; c < 200; c++) {
    const samples = new Float32Array(CHUNK);
    for (let i = 0; i < CHUNK; i++) {
      const sec = videoAt((c * CHUNK + i) / RATE - LATENCY);
      if (sec !== null && Math.abs(sec - Math.round(sec)) < 0.0004)
        samples[i] = 1;
    }
    chunks.push({ t: (c * CHUNK) / RATE, samples });
  }
  const readings: VideoReading[] = [];
  for (let i = 0; i < 200; i++) {
    const t = i * 0.1 + 0.03;
    const sec = videoAt(t);
    // The player's answers shake by a few milliseconds.
    if (sec !== null)
      readings.push({ t, sec: sec + ((i * 7) % 11) / 1000 - 0.005 });
  }
  return { chunks, readings };
};

const hits = (samples: Float32Array) =>
  Array.from(samples).flatMap((value, i) => (value ? [i / RATE] : []));

describe("layOnVideo", () => {
  const options = { latencySec: LATENCY, durationSec: 12, sampleRate: RATE };

  it("puts every hit where the video has it", () => {
    const { chunks, readings } = listen(0);
    const found = hits(layOnVideo(chunks, readings, options));
    expect(found).toHaveLength(12);
    found.forEach((sec) =>
      expect(Math.abs(sec - Math.round(sec))).toBeLessThan(0.004),
    );
  });

  it("goes on in the right place after the video stalled", () => {
    const { chunks, readings } = listen(1.5);
    const late = hits(layOnVideo(chunks, readings, options)).filter(
      (sec) => sec > 10.5,
    );
    expect(late).toHaveLength(1);
    expect(late[0]).toBeCloseTo(11, 1);
  });

  it("is as long as the video and silent without any readings", () => {
    const { chunks } = listen(0);
    const out = layOnVideo(chunks, [], options);
    expect(out).toHaveLength(12 * RATE);
    expect(hits(out)).toEqual([]);
  });
});

describe("evenHits", () => {
  it("doesn't let one jump out of silence drown the band", () => {
    const band = Array.from({ length: 99 }, (_, i) => ({
      t: i,
      s: i % 2 ? 0.1 : 0.05,
    }));
    const even = evenHits([{ t: 0.5, s: 1 }, ...band]);
    expect(even[0].s).toBe(1);
    expect(even[2].s).toBeCloseTo(1);
    expect(even[1].s).toBeCloseTo(0.5);
    // Once even, they stay as they are.
    expect(evenHits(even)).toEqual(even);
  });
});

describe("heardShare", () => {
  it("says how much of the video went by", () => {
    expect(
      heardShare(
        [
          { t: 0, sec: 0 },
          { t: 60, sec: 50 },
        ],
        100,
      ),
    ).toBe(0.5);
    expect(heardShare([], 100)).toBe(0);
  });
});
