import { describe, expect, it } from "vitest";

import { AppAudioMixer, AppAudioStream } from "./appAudioMixer";

/** Deterministic 0..1 noise, so a failing run reproduces. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Runs a page context and the interface against each other on their own clocks
 * and returns, for every metronome click the page rendered, how long after the
 * page rendered it the interface played it ("delay", in true seconds).
 *
 * The page renders `batch`-frame batches on its clock (srcPpm off nominal), each
 * arriving at the audio process after a random 0..jitterMs transport delay (or
 * after a stall ends). The interface asks for `block` frames at a time on its
 * clock (dstPpm off nominal). A constant delay = the click track stays locked to
 * where the app thinks it is; a growing or wobbling one = drift.
 */
function simulate({
  srcRate = 48000, dstRate = 48000, srcPpm = 0, dstPpm = 0, seconds = 300,
  batch = 512, block = 128, jitterMs = 6, stalls = [], clickEverySec = 0.5, seed = 1,
}) {
  const srcTrue = srcRate * (1 + srcPpm * 1e-6);
  const dstTrue = dstRate * (1 + dstPpm * 1e-6);
  const clickPeriod = Math.round(srcRate * clickEverySec);
  const rand = lcg(seed);
  const mixer = new AppAudioMixer({ dstRate });
  const stream = mixer.add("ctx", srcRate);

  let nextBatch = 0;
  let nextArrival = null;
  let lastArrival = 0;
  const batchData = new Float32Array(batch * 2);
  const arrivalOf = (b) => {
    const generated = ((b + 1) * batch) / srcTrue;
    let t = generated + (rand() * jitterMs) / 1000;
    for (const s of stalls) if (generated >= s.at && generated < s.at + s.ms / 1000) t = Math.max(t, s.at + s.ms / 1000);
    t = Math.max(t, lastArrival); // a MessagePort delivers in order
    lastArrival = t;
    return t;
  };
  const pushBatch = (b) => {
    batchData.fill(0);
    const first = b * batch;
    const firstClick = Math.ceil(first / clickPeriod) * clickPeriod;
    for (let f = firstClick; f < first + batch; f += clickPeriod) {
      batchData[(f - first) * 2] = 1;
      batchData[(f - first) * 2 + 1] = 1;
    }
    mixer.push("ctx", batchData);
  };

  const out = new Float32Array(block * 2);
  const clicks = []; // { at, delay }
  let lastHit = -Infinity;
  const blocks = Math.floor((seconds * dstTrue) / block);
  for (let j = 0; j < blocks; j++) {
    const now = (j * block) / dstTrue;
    if (nextArrival === null) nextArrival = arrivalOf(nextBatch);
    while (nextArrival <= now) {
      pushBatch(nextBatch);
      nextBatch++;
      nextArrival = arrivalOf(nextBatch);
    }
    out.fill(0);
    mixer.mixInto(out, block, 2);
    for (let k = 0; k < block; k++) {
      const idx = j * block + k;
      if (out[k * 2] > 0.25 && idx - lastHit > 1000) {
        lastHit = idx;
        const playedAt = idx / dstTrue;
        // The click it belongs to: the latest one rendered before it played.
        const clickIdx = Math.floor((playedAt * srcTrue) / clickPeriod);
        const renderedAt = (clickIdx * clickPeriod) / srcTrue;
        clicks.push({ at: playedAt, delay: playedAt - renderedAt });
      }
    }
  }
  return { clicks, stream, srcTrue, clickPeriod };
}

const spreadMs = (clicks) => {
  const d = clicks.map((c) => c.delay);
  return (Math.max(...d) - Math.min(...d)) * 1000;
};
const meanMs = (clicks) => (clicks.reduce((a, c) => a + c.delay, 0) / clicks.length) * 1000;

describe("AppAudioStream — clock drift", () => {
  it.each([
    { srcPpm: 0, dstPpm: 0 },
    { srcPpm: 150, dstPpm: -100 },
    { srcPpm: -200, dstPpm: 120 },
  ])("keeps every click at the same delay for 10 minutes (page $srcPpm ppm, interface $dstPpm ppm)", ({ srcPpm, dstPpm }) => {
    const { clicks, stream } = simulate({ srcPpm, dstPpm, seconds: 600 });
    const settled = clicks.filter((c) => c.at > 60);
    expect(settled.length).toBeGreaterThan(1000);
    // Without the controller 250 ppm would walk 135 ms over these 9 minutes.
    expect(spreadMs(settled)).toBeLessThan(1);
    expect(stream.counters.underruns).toBe(0);
    expect(stream.counters.overflows).toBe(0);
    // Delay ≈ target fill plus the average transport lag of a batch.
    expect(meanMs(settled)).toBeGreaterThan(38);
    expect(meanMs(settled)).toBeLessThan(55);
  });

  it("settles within the first minute, starting from the worst clock pair", () => {
    const { clicks } = simulate({ srcPpm: 300, dstPpm: -300, seconds: 180 });
    const late = clicks.filter((c) => c.at > 60);
    const final = meanMs(clicks.filter((c) => c.at > 150));
    for (const c of late) expect(Math.abs(c.delay * 1000 - final)).toBeLessThan(1);
  });

  it("comes back to the same delay after a 300 ms transport stall", () => {
    const { clicks, stream } = simulate({ srcPpm: 100, dstPpm: -50, seconds: 240, stalls: [{ at: 120, ms: 300 }] });
    const before = meanMs(clicks.filter((c) => c.at > 60 && c.at < 119));
    const after = clicks.filter((c) => c.at > 135);
    expect(stream.counters.underruns).toBe(1);
    for (const c of after) expect(Math.abs(c.delay * 1000 - before)).toBeLessThan(1);
  });
});

describe("AppAudioStream — basics", () => {
  it("converts 44.1 kHz to 48 kHz at the right pitch", () => {
    const s = new AppAudioStream({ srcRate: 44100, dstRate: 48000 });
    const src = new Float32Array(44100 * 2 * 2);
    for (let i = 0; i < 44100 * 2; i++) {
      const v = Math.sin((2 * Math.PI * 1000 * i) / 44100);
      src[2 * i] = v;
      src[2 * i + 1] = v;
    }
    s.push(src.subarray(0, 4410 * 2)); // 100 ms
    const L = new Float32Array(48000);
    const R = new Float32Array(48000);
    // Feed and read in step for 1 s of output.
    let fed = 4410;
    for (let o = 0; o < 48000; o += 480) {
      s.push(src.subarray(fed * 2, (fed + 441) * 2));
      fed += 441;
      expect(s.readAdd(L.subarray(o), R.subarray(o), 480)).toBe(true);
    }
    let crossings = 0;
    for (let i = 1; i < 48000; i++) if (L[i - 1] < 0 && L[i] >= 0) crossings++;
    expect(crossings).toBeGreaterThanOrEqual(999);
    expect(crossings).toBeLessThanOrEqual(1001);
    // Interpolation keeps the level.
    expect(Math.max(...L.subarray(1000, 2000))).toBeGreaterThan(0.99);
  });

  it("waits for the target fill before playing", () => {
    const s = new AppAudioStream({ srcRate: 48000, dstRate: 48000, targetMs: 40 });
    const L = new Float32Array(128);
    const R = new Float32Array(128);
    s.push(new Float32Array(1000 * 2));
    expect(s.readAdd(L, R, 128)).toBe(false);
    s.push(new Float32Array(1000 * 2));
    expect(s.readAdd(L, R, 128)).toBe(true);
  });

  it("cuts a burst back to the target fill", () => {
    const s = new AppAudioStream({ srcRate: 48000, dstRate: 48000, targetMs: 40 });
    const L = new Float32Array(128);
    const R = new Float32Array(128);
    s.push(new Float32Array(2000 * 2));
    s.readAdd(L, R, 128);
    s.push(new Float32Array(48000 * 0.5 * 2)); // half a second at once
    expect(s.counters.overflows).toBe(1);
    expect(s.fill()).toBeCloseTo(1920, 0);
  });

  it("mixes every source into each output pair", () => {
    const m = new AppAudioMixer({ dstRate: 48000, targetMs: 10 });
    m.add("a", 48000);
    m.add("b", 48000);
    const ones = new Float32Array(960 * 2).fill(0.25);
    m.push("a", ones);
    m.push("b", ones);
    const out = new Float32Array(64 * 4);
    expect(m.mixInto(out, 64, 4)).toBe(true);
    expect(out[0]).toBeCloseTo(0.5);
    expect(out[3]).toBeCloseTo(0.5);
  });

  it("counts silence sent as a frame count like silence sent as samples", () => {
    const sent = new AppAudioStream({ srcRate: 48000, dstRate: 48000, targetMs: 40 });
    const counted = new AppAudioStream({ srcRate: 48000, dstRate: 48000, targetMs: 40 });
    const tone = new Float32Array(512 * 2).fill(0.5);
    const L1 = new Float32Array(128);
    const R1 = new Float32Array(128);
    const L2 = new Float32Array(128);
    const R2 = new Float32Array(128);
    for (let batch = 0; batch < 40; batch++) {
      // A click now and then, nothing in between.
      if (batch % 10 === 0) {
        sent.push(tone);
        counted.push(tone);
      } else {
        sent.push(new Float32Array(512 * 2));
        counted.pushSilence(512);
      }
      for (let b = 0; b < 4; b++) {
        L1.fill(0);
        R1.fill(0);
        L2.fill(0);
        R2.fill(0);
        sent.readAdd(L1, R1, 128);
        counted.readAdd(L2, R2, 128);
        expect(Array.from(L2)).toEqual(Array.from(L1));
      }
    }
    expect(counted.fill()).toBe(sent.fill());
    expect(counted.counters).toEqual(sent.counters);
  });

  it("zeroes what an earlier lap of the ring left behind", () => {
    const s = new AppAudioStream({ srcRate: 1000, dstRate: 1000, targetMs: 10 });
    s.push(new Float32Array(s.capacity * 2).fill(1));
    s.pushSilence(s.capacity + 5); // wraps the ring
    expect(s.ring.every((v) => v === 0)).toBe(true);
  });

  it("renders the mix on its own for the engine to share out", () => {
    const m = new AppAudioMixer({ dstRate: 48000, targetMs: 10 });
    expect(m.render(64)).toBeNull();
    m.add("a", 48000);
    expect(m.render(64)).toBeNull(); // still filling
    m.push("a", new Float32Array(960 * 2).fill(0.25));
    const mix = m.render(64);
    expect(mix.left[0]).toBeCloseTo(0.25);
    expect(mix.right[63]).toBeCloseTo(0.25);
  });
});
