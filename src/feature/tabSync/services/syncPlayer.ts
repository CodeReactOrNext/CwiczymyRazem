import { readPersistedOutputDeviceId } from "hooks/useNativeOutputDevice";
import { applySinkId } from "utils/applyAudioSinkId";

/**
 * Plays the recording in the sync tool, with a click on the tab's beats and a
 * short pluck on the tab's notes laid over it.
 *
 * Everything runs on one AudioContext, sample-accurate: the recording is a
 * buffer source, and the click and the plucks are scheduled against the same
 * clock a fifth of a second ahead. That is the whole point of the tool — a
 * player has to hear whether the tab and the band hit together, so neither
 * may wander against the other. Slower speeds play a pre-stretched copy at
 * rate 1, so the arithmetic stays the same and the pitch does not drop.
 *
 * A video can make the music instead (playVideo). It keeps its own time, so
 * there the video leads: the click and the plucks are laid over wherever it
 * says it is, and re-laid when it wanders.
 */

export interface SyncSound {
  /** Seconds into the recording. */
  sec: number;
  kind: "click" | "note";
  accent?: boolean;
  midi?: number;
  short?: boolean;
  low?: boolean;
}

/** The music from a video player — YouTube's, behind what this needs of it. */
export interface SyncVideo {
  start(sec: number, rate: number): void;
  pause(): void;
  setVolume(volume: number): void;
  /** Where the video is and whether it moves; null while it can't say. */
  read(): Promise<{
    sec: number;
    state: "playing" | "waiting" | "paused" | "ended";
  } | null>;
}

const LOOKAHEAD_SEC = 0.2;
const TICK_MS = 25;

const VIDEO_START_POLL_MS = 40;
const VIDEO_CHECK_MS = 200;
/** Past this the click is moved onto the video; below it, it's the reading that shakes. */
const VIDEO_DRIFT_SEC = 0.015;
/** This far off the video stalled or jumped — no need to wait for five readings. */
const VIDEO_JUMP_SEC = 0.15;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** How far to move the click, given how far the video was ahead at the last readings. */
export function videoCorrection(misses: readonly number[]): number {
  const last = misses.slice(-2);
  if (
    last.length === 2 &&
    last.every((miss) => Math.abs(miss) > VIDEO_JUMP_SEC)
  )
    return last[1];
  if (misses.length < 5) return 0;
  const drift = median(misses.slice(-5));
  return Math.abs(drift) > VIDEO_DRIFT_SEC ? drift : 0;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export class SyncPlayer {
  private readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly recording: GainNode;
  private readonly clicks: GainNode;
  private readonly notes: GainNode;
  private readonly buffers = new Map<number, AudioBuffer>();
  private source: AudioBufferSourceNode | null = null;
  private video: SyncVideo | null = null;
  private videoLength = 0;
  /** Counts plays, so a reading that comes back after a stop is dropped. */
  private videoRun = 0;
  /** The video stopped by itself, short of its end. */
  onStalled: (() => void) | null = null;
  private timer: number | null = null;
  private startCtx = 0;
  private startPos = 0;
  private rate = 1;
  private cursor = 0;
  private getSounds: ((from: number, to: number) => SyncSound[]) | null = null;
  private onEnded: (() => void) | null = null;
  playing = false;

  constructor(buffer: AudioBuffer | null) {
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    void applySinkId(this.ctx, readPersistedOutputDeviceId());
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.recording = this.ctx.createGain();
    this.recording.connect(this.master);
    this.clicks = this.ctx.createGain();
    this.clicks.gain.value = 0.45;
    this.clicks.connect(this.master);
    const tone = this.ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 3400;
    tone.connect(this.master);
    this.notes = this.ctx.createGain();
    this.notes.gain.value = 0.5;
    this.notes.connect(tone);
    if (buffer) this.buffers.set(1, buffer);
  }

  get duration(): number {
    if (this.video) return this.videoLength;
    return this.buffers.get(1)?.duration ?? this.videoLength;
  }

  hasRate(rate: number): boolean {
    return this.buffers.has(rate);
  }

  addRate(rate: number, buffer: AudioBuffer) {
    this.buffers.set(rate, buffer);
  }

  /** Seconds into the recording, wherever the transport is. */
  position(fallback: number): number {
    if (!this.playing) return fallback;
    const elapsed = Math.max(0, this.ctx.currentTime - this.startCtx);
    return Math.min(this.duration, this.startPos + elapsed * this.rate);
  }

  play(
    fromSec: number,
    rate: number,
    sounds: (from: number, to: number) => SyncSound[],
    onEnded: () => void,
  ) {
    this.stop();
    const buffer = this.buffers.get(rate) ?? this.buffers.get(1);
    if (!buffer) return;
    const usedRate = this.buffers.has(rate) ? rate : 1;
    if (this.ctx.state === "suspended") void this.ctx.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.recording);
    const at = Math.max(0, Math.min(fromSec, this.duration));
    this.startCtx = this.ctx.currentTime + 0.05;
    this.startPos = at;
    this.rate = usedRate;
    this.cursor = at;
    // A stretched copy is longer by 1/rate: the same moment sits further in.
    source.start(this.startCtx, at / usedRate);
    source.onended = () => {
      if (this.source === source) {
        this.stop();
        this.onEnded?.();
      }
    };
    this.source = source;
    this.getSounds = sounds;
    this.onEnded = onEnded;
    this.playing = true;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  /**
   * Plays the video from `fromSec` of the recording's timeline; the video's own
   * time is `shiftSec` further on. Nothing moves until the picture does, so the
   * playhead and the click never run ahead of a video still loading.
   */
  playVideo(
    video: SyncVideo,
    {
      fromSec,
      rate,
      shiftSec,
      durationSec,
    }: {
      fromSec: number;
      rate: number;
      shiftSec: number;
      durationSec: number;
    },
    sounds: (from: number, to: number) => SyncSound[],
    onEnded: () => void,
  ) {
    this.stop();
    if (this.ctx.state === "suspended") void this.ctx.resume();
    this.video = video;
    this.videoLength = durationSec;
    this.startCtx = Infinity;
    this.startPos = Math.max(0, Math.min(fromSec, durationSec));
    this.rate = rate;
    this.cursor = this.startPos;
    this.getSounds = sounds;
    this.onEnded = onEnded;
    this.playing = true;
    const videoSec = Math.max(0, this.startPos + shiftSec);
    video.start(videoSec, rate);
    void this.followVideo(video, videoSec, shiftSec, ++this.videoRun);
  }

  private async followVideo(
    video: SyncVideo,
    startSec: number,
    shiftSec: number,
    run: number,
  ) {
    let first: number | null = null;
    let misses: number[] = [];
    let still = 0;
    for (;;) {
      const reading = await video.read();
      const now = this.ctx.currentTime;
      if (run !== this.videoRun) return;
      const started = this.startCtx !== Infinity;
      if (reading?.state === "playing") {
        still = 0;
        const pos = reading.sec - shiftSec;
        if (started) {
          misses = [...misses.slice(-4), pos - this.position(pos)];
          const correction = videoCorrection(misses);
          if (correction) {
            this.startPos += correction;
            misses = [];
          }
        } else if (Math.abs(reading.sec - startSec) < 2) {
          // "Playing" comes a moment before the picture moves, and right after
          // a seek the old time may still be reported.
          if (first !== null && reading.sec > first + 0.02) {
            this.startPos = pos;
            this.startCtx = now;
            this.cursor = pos;
            this.timer = window.setInterval(() => this.schedule(), TICK_MS);
          } else first ??= reading.sec;
        }
      } else if (started && reading?.state === "ended") {
        this.stop();
        this.onEnded?.();
        return;
      } else if (started && reading?.state === "paused" && ++still >= 3) {
        // Paused on the video's side: the tool stops where it stopped.
        this.stop();
        this.onStalled?.();
        return;
      }
      await wait(started ? VIDEO_CHECK_MS : VIDEO_START_POLL_MS);
      if (run !== this.videoRun) return;
    }
  }

  /** Stops and returns where it stopped. */
  stop(): number {
    const at = this.position(this.startPos);
    this.videoRun += 1;
    this.video?.pause();
    this.video = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.source) {
      const source = this.source;
      this.source = null;
      try {
        source.stop();
      } catch {
        /* already ended */
      }
      source.disconnect();
    }
    this.playing = false;
    return at;
  }

  setRecordingVolume(volume: number) {
    this.recording.gain.value = volume;
  }

  dispose() {
    this.stop();
    void this.ctx.close().catch(() => {});
  }

  private ctxTime(sec: number): number {
    return this.startCtx + (sec - this.startPos) / this.rate;
  }

  private schedule() {
    if (!this.playing || !this.getSounds) return;
    const now = this.position(this.startPos);
    const to = now + LOOKAHEAD_SEC * this.rate;
    const from = Math.max(this.cursor, now - 0.005);
    if (to <= from) return;
    for (const sound of this.getSounds(from, to)) {
      const at = this.ctxTime(sound.sec);
      if (at < this.ctx.currentTime) continue;
      if (sound.kind === "click") this.click(at, !!sound.accent);
      else if (sound.midi !== undefined)
        this.pluck(at, sound.midi, !!sound.short, !!sound.low);
    }
    this.cursor = to;
  }

  private click(at: number, accent: boolean) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.6 : 0.35, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    osc.connect(gain).connect(this.clicks);
    osc.start(at);
    osc.stop(at + 0.06);
  }

  private pluck(at: number, midi: number, short: boolean, low: boolean) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = low ? "sine" : "triangle";
    // A bass an octave up: laptop speakers would swallow it otherwise.
    osc.frequency.value = 440 * Math.pow(2, (midi + (low ? 12 : 0) - 69) / 12);
    const length = (short ? 0.12 : 0.34) / this.rate;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(low ? 0.5 : 0.3, at + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(this.notes);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  setClickVolume(volume: number) {
    this.clicks.gain.value = volume;
  }

  setNotesVolume(volume: number) {
    this.notes.gain.value = volume;
  }
}
