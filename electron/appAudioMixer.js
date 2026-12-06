// Mixes the app's own sound (metronome, tab playback, backing tracks, UI sounds —
// everything the page renders with Web Audio) into the native ASIO output stream.
//
// Why: ASIO4ALL (and some other consumer ASIO drivers) take the whole sound card,
// outputs included. A laptop player with one USB headset then hears the guitar
// through the amp, but the page's Web Audio has nowhere to play — the metronome
// goes silent. Instead of fighting the driver for the device, the page renders
// with no output device of its own and hands its samples to the audio process,
// which plays them through the stream it already owns.
//
// The catch is two clocks. Each page AudioContext renders on its own clock (a
// system timer once it has no device), the interface plays on its crystal. They
// differ by up to a few hundred ppm, which over a 30-minute session is tens of
// milliseconds — a metronome that slowly walks away from the guitar. So every
// source gets its own FIFO, and a resampler that reads it a hair faster or slower
// (at most ±0.2%) to hold the FIFO at a constant fill. A constant fill is a
// constant delay between "the page scheduled this click" and "the interface
// played it", which is the one property the timing scorer needs.
//
// Pure JS, no Electron/audify imports: the engine owns the stream and calls
// mixInto() from its block callback; the tests drive it with simulated clocks.

const DEFAULT_TARGET_MS = 40;
// Above target + this, the FIFO is cut back to target in one jump (a click, but
// the alternative is a permanently late metronome).
const OVERFLOW_EXTRA_MS = 150;
const RING_SECONDS = 2;
// Controller: proportional on the smoothed fill error, plus an integral that
// soaks up the steady clock offset so the fill ends exactly at target. Error in
// seconds → adjustment as a fraction (0.5 · 1 ms = 500 ppm). Loop bandwidth
// ~0.5 rad/s (a 2 s time constant), the integral's zero a decade below it and the
// fill smoothing (1 s) a factor two above — ~55° of phase margin, so it locks in
// seconds without ringing. The smoothing still takes the batch-arrival sawtooth
// (~94 Hz) down to well under a frame.
const KP = 0.5;
const KI = 0.025;
const FILL_TAU_SEC = 1;
const MAX_ADJ = 0.002; // ±0.2% — ~3.5 cents, inaudible on clicks and music alike

/** One page AudioContext's sound on its way to the interface. Stereo in,
 *  stereo out; any rate in, the stream's rate out. */
class AppAudioStream {
  constructor({ srcRate, dstRate, targetMs = DEFAULT_TARGET_MS } = {}) {
    if (!srcRate || !dstRate) throw new Error("AppAudioStream: srcRate and dstRate are required");
    this.srcRate = srcRate;
    this.dstRate = dstRate;
    this.targetFrames = Math.round((targetMs / 1000) * srcRate);
    this.overflowFrames = this.targetFrames + Math.round((OVERFLOW_EXTRA_MS / 1000) * srcRate);
    this.capacity = Math.max(this.overflowFrames * 2, Math.round(RING_SECONDS * srcRate));
    this.ring = new Float32Array(this.capacity * 2);
    this.written = 0; // absolute source frames pushed so far
    this.readPos = 0; // absolute fractional source frame the next output sample reads at
    this.buffering = true;
    this.fillEma = this.targetFrames;
    this.integral = 0;
    this.adj = 0;
    this.counters = { underruns: 0, overflows: 0, pushed: 0, played: 0 };
  }

  setDstRate(dstRate) {
    if (dstRate && dstRate !== this.dstRate) this.dstRate = dstRate;
  }

  fill() {
    return this.written - this.readPos;
  }

  /** Interleaved stereo frames from the page, in order. */
  push(data) {
    const frames = data.length >> 1;
    const cap = this.capacity;
    for (let i = 0; i < frames; i++) {
      const slot = ((this.written + i) % cap) * 2;
      this.ring[slot] = data[2 * i];
      this.ring[slot + 1] = data[2 * i + 1];
    }
    this.written += frames;
    this.counters.pushed += frames;
    this.checkOverflow();
  }

  /** `frames` of nothing: the page's context is running but silent. Same as
   *  push() with zeros, minus the zeros crossing the process boundary — the
   *  FIFO still has to advance, or the controller would lose the page's clock. */
  pushSilence(frames) {
    if (!(frames > 0)) return;
    const cap = this.capacity;
    let at = this.written % cap;
    let left = frames;
    while (left > 0) {
      const run = Math.min(left, cap - at);
      this.ring.fill(0, at * 2, (at + run) * 2);
      left -= run;
      at = 0;
    }
    this.written += frames;
    this.counters.pushed += frames;
    this.checkOverflow();
  }

  checkOverflow() {
    // The reader fell more than the ring behind (it stopped reading — stream
    // closed for a moment): what it would read next is already overwritten.
    if (this.fill() > this.overflowFrames && !this.buffering) this.cutToTarget();
    else if (this.fill() > this.capacity - 4) this.cutToTarget();
  }

  cutToTarget() {
    this.counters.overflows++;
    this.readPos = this.written - this.targetFrames;
    this.fillEma = this.targetFrames;
    this.integral = 0;
  }

  sampleAt(absFrame, ch) {
    // Never asked for a frame before the oldest one still in the ring: the
    // reader stays at least 1 frame ahead of overwriting (see push/read).
    return this.ring[(absFrame % this.capacity) * 2 + ch];
  }

  /** Adds n output frames into outL/outR. Returns false when it had nothing to
   *  play (still buffering, or just ran dry). */
  readAdd(outL, outR, n) {
    if (this.buffering) {
      if (this.fill() < this.targetFrames) return false;
      // First start, or back after running dry: begin exactly at target so the
      // delay is the same as before the gap, not whatever piled up meanwhile.
      this.readPos = this.written - this.targetFrames;
      this.fillEma = this.targetFrames;
      this.buffering = false;
    }

    const step = (this.srcRate / this.dstRate) * (1 + this.adj);
    // 4-point Hermite needs one frame behind and two ahead of the read point.
    const needed = n * step + 3;
    if (this.fill() < needed) {
      this.counters.underruns++;
      this.buffering = true;
      return false;
    }

    let pos = this.readPos;
    for (let i = 0; i < n; i++) {
      const i0 = Math.floor(pos);
      const t = pos - i0;
      for (let ch = 0; ch < 2; ch++) {
        const xm1 = this.sampleAt(i0 - 1 < 0 ? 0 : i0 - 1, ch);
        const x0 = this.sampleAt(i0, ch);
        const x1 = this.sampleAt(i0 + 1, ch);
        const x2 = this.sampleAt(i0 + 2, ch);
        const c1 = 0.5 * (x1 - xm1);
        const c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2;
        const c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
        const v = ((c3 * t + c2) * t + c1) * t + x0;
        if (ch === 0) outL[i] += v;
        else outR[i] += v;
      }
      pos += step;
    }
    this.readPos = pos;
    this.counters.played += n;

    // Rate control, once per block.
    const dt = n / this.dstRate;
    const alpha = Math.min(1, dt / FILL_TAU_SEC);
    this.fillEma += (this.fill() - this.fillEma) * alpha;
    const err = (this.fillEma - this.targetFrames) / this.srcRate; // seconds; + = too full
    this.integral += err * dt;
    const maxIntegral = MAX_ADJ / KI;
    if (this.integral > maxIntegral) this.integral = maxIntegral;
    else if (this.integral < -maxIntegral) this.integral = -maxIntegral;
    const adj = KP * err + KI * this.integral;
    this.adj = adj > MAX_ADJ ? MAX_ADJ : adj < -MAX_ADJ ? -MAX_ADJ : adj;
    return true;
  }

  /** Delay from the page rendering a frame to the interface being handed it. */
  latencyMs() {
    return (this.fillEma / this.srcRate) * 1000;
  }

  stats() {
    return {
      ...this.counters,
      fillMs: (this.fill() / this.srcRate) * 1000,
      latencyMs: this.latencyMs(),
      adjPpm: this.adj * 1e6,
      buffering: this.buffering,
    };
  }
}

/** Adds a rendered stereo mix into an interleaved block of `outChannels`. */
function addInto(out, mix, n, outChannels) {
  const L = mix.left;
  const R = mix.right;
  if (outChannels === 1) {
    for (let i = 0; i < n; i++) out[i] += 0.5 * (L[i] + R[i]);
  } else {
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < outChannels; ch++) out[i * outChannels + ch] += ch % 2 === 0 ? L[i] : R[i];
    }
  }
}

/** All the page's sources, summed into the engine's output block. */
class AppAudioMixer {
  constructor({ dstRate = 48000, targetMs = DEFAULT_TARGET_MS } = {}) {
    this.dstRate = dstRate;
    this.targetMs = targetMs;
    this.streams = new Map();
    this.tmpL = new Float32Array(0);
    this.tmpR = new Float32Array(0);
  }

  setDstRate(dstRate) {
    this.dstRate = dstRate;
    for (const s of this.streams.values()) s.setDstRate(dstRate);
  }

  add(id, srcRate) {
    const s = new AppAudioStream({ srcRate, dstRate: this.dstRate, targetMs: this.targetMs });
    this.streams.set(id, s);
    return s;
  }

  remove(id) {
    this.streams.delete(id);
  }

  push(id, data) {
    const s = this.streams.get(id);
    if (s) s.push(data);
  }

  pushSilence(id, frames) {
    const s = this.streams.get(id);
    if (s) s.pushSilence(frames);
  }

  get size() {
    return this.streams.size;
  }

  /** Sums n frames of every source into the mixer's own left/right buffers and
   *  returns them, or null when nothing played. The buffers are reused on the
   *  next call. */
  render(n) {
    if (this.streams.size === 0) return null;
    if (this.tmpL.length < n) {
      this.tmpL = new Float32Array(n);
      this.tmpR = new Float32Array(n);
    }
    const L = this.tmpL;
    const R = this.tmpR;
    L.fill(0, 0, n);
    R.fill(0, 0, n);
    let any = false;
    for (const s of this.streams.values()) if (s.readAdd(L, R, n)) any = true;
    return any ? { left: L, right: R } : null;
  }

  /** Adds every source into an interleaved output block of `outChannels`
   *  (left on even channels, right on odd — same layout as the amp). */
  mixInto(out, n, outChannels) {
    const mix = this.render(n);
    if (!mix) return false;
    addInto(out, mix, n, outChannels);
    return true;
  }

  stats() {
    const out = {};
    for (const [id, s] of this.streams) out[id] = s.stats();
    return out;
  }
}

module.exports = { AppAudioMixer, AppAudioStream, addInto, DEFAULT_TARGET_MS };
