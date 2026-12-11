/**
 * Measuring a camera: the player hits muted strings a few times in front of
 * it, and every hit is found twice — as an attack in the guitar, and as the
 * frame where the hand moves most just after it. The gap between the two is
 * how late the camera's picture runs behind the guitar.
 *
 * The guitar comes the way it comes into a video take: the window opens a
 * take, takes the guitar the engine sends it, and throws the take away. That
 * keeps the measurement on the very clock a take is scheduled on, and needs
 * nothing from the desktop shell that it does not already do.
 *
 * Frames near each hit are kept as small pictures, so the player can check
 * the match by eye and correct it (CameraSyncDialog).
 */
import type { Envelope, FrameSample } from "../utils/cameraSync";
import { appendToEnvelope, createEnvelope, findOnsets, frameMotion, hitFrame, recentLevel } from "../utils/cameraSync";
import type { CameraMode } from "./cameraStream";
import { cameraModeOf, frameWallMs, openCamera } from "./cameraStream";

/** Hits a measurement asks for. */
export const CALIBRATION_HITS = 4;
/** The frames kept for each hit, around the moment it was heard. */
export const HIT_KEEP_BEFORE_MS = 120;
export const HIT_KEEP_AFTER_MS = 420;
/** Frames waiting to find out whether a hit is about to claim them. */
const ROLLING_MS = 1600;
const THUMB_WIDTH = 384;
const THUMB_HEIGHT = 216;
/** Movement is read from a picture this small: enough for a hand, cheap at 60 fps. */
const MOTION_WIDTH = 64;
const MOTION_HEIGHT = 36;
/** A measurement nobody finishes stops by itself. */
const MAX_MEASURE_MS = 20_000;
/** Movement this large fills the meter. */
const MOTION_FULL_SCALE = 24;

export interface CalibrationFrame extends FrameSample {
  image: ImageBitmap;
}

export interface CalibrationHit {
  /** When the hit's attack reached the engine, on the wall clock. */
  onsetMs: number;
  /** The frames around it, in order. */
  frames: CalibrationFrame[];
  /** The camera's delay this hit alone suggests; null when its frame was not found. */
  autoDelayMs: number | null;
}

export interface CalibrationResult {
  hits: CalibrationHit[];
  envelope: Envelope;
  mode: CameraMode;
  /** How long one of the camera's frames lasts, ms. */
  frameMs: number;
}

export interface CalibrationLive {
  hits: number;
  /** The guitar's level just now, 0–1. */
  level: number;
  /** How much the picture is moving just now, 0–1. */
  motion: number;
}

export interface CameraCalibration {
  stream: MediaStream;
  mode: CameraMode;
  /** Resolves once enough hits are in and their frames have arrived, or the time is up. */
  done: Promise<void>;
  live: () => CalibrationLive;
  /** Stops listening and hands over what was found. */
  finish: () => Promise<CalibrationResult>;
  /** Stops and throws everything away. */
  cancel: () => void;
}

/** No guitar comes in — the amp and Pitch Detect are both off. */
export class NoGuitarError extends Error {
  constructor() {
    super("No guitar is coming in");
    this.name = "NoGuitarError";
  }
}

function inKeepWindow(frame: FrameSample, onsetMs: number) {
  return frame.stampMs >= onsetMs - HIT_KEEP_BEFORE_MS && frame.stampMs <= onsetMs + HIT_KEEP_AFTER_MS;
}

function typicalFrameMs(samples: readonly FrameSample[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const gap = samples[i].stampMs - samples[i - 1].stampMs;
    if (gap > 0 && gap < 200) gaps.push(gap);
  }
  if (gaps.length === 0) return 1000 / 30;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

export async function startCameraCalibration(deviceId: string | null): Promise<CameraCalibration> {
  const api = window.takes;
  if (!api) throw new Error("Measuring the camera is only available in the desktop app");

  const stream = await openCamera(deviceId);
  const stopCamera = () => stream.getTracks().forEach((track) => track.stop());
  let guitarOn = false;
  try {
    const started = await api.start({ mode: "video", title: "", split: false, container: "webm" });
    guitarOn = true;
    if (!started.guitar) throw new NoGuitarError();
  } catch (error) {
    if (guitarOn) await api.finish({ discard: true }).catch(() => {});
    stopCamera();
    throw error;
  }

  const mode = cameraModeOf(stream);
  const envelope = createEnvelope();
  const samples: FrameSample[] = [];
  let rolling: CalibrationFrame[] = [];
  const kept = new Set<CalibrationFrame>();
  const hits: { onsetMs: number; frames: CalibrationFrame[] }[] = [];
  let lastMotion = 0;
  let ended = false;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const timeout = window.setTimeout(() => resolveDone(), MAX_MEASURE_MS);

  const unsubscribe = api.onGuitar((bytes, sampleRate, endWallMs) => {
    if (ended) return;
    // A copy: the view may not sit on a 4-byte boundary.
    const pcm = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    appendToEnvelope(envelope, pcm, sampleRate, endWallMs);
    for (const onsetMs of findOnsets(envelope)) {
      if (hits.length >= CALIBRATION_HITS) break;
      const lastHit = hits[hits.length - 1];
      if (lastHit && onsetMs <= lastHit.onsetMs + 200) continue;
      const frames = rolling.filter((frame) => inKeepWindow(frame, onsetMs));
      frames.forEach((frame) => kept.add(frame));
      hits.push({ onsetMs, frames });
    }
  });

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const motionCanvas = document.createElement("canvas");
  motionCanvas.width = MOTION_WIDTH;
  motionCanvas.height = MOTION_HEIGHT;
  const motionContext = motionCanvas.getContext("2d", { willReadFrequently: true });
  let previous: Uint8ClampedArray | null = null;
  let frameCallback = 0;

  const prune = (latestMs: number) => {
    const cutoff = latestMs - ROLLING_MS;
    const stay: CalibrationFrame[] = [];
    for (const frame of rolling) {
      if (frame.stampMs >= cutoff) stay.push(frame);
      else if (!kept.has(frame)) frame.image.close();
    }
    rolling = stay;
  };

  const onFrame = (now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadata) => {
    if (ended) return;
    frameCallback = video.requestVideoFrameCallback(onFrame);
    const stampMs = frameWallMs(now, metadata);
    let motion = 0;
    if (motionContext) {
      motionContext.drawImage(video, 0, 0, MOTION_WIDTH, MOTION_HEIGHT);
      const pixels = motionContext.getImageData(0, 0, MOTION_WIDTH, MOTION_HEIGHT).data;
      motion = frameMotion(previous, pixels);
      previous = pixels;
    }
    lastMotion = motion;
    samples.push({ stampMs, motion });

    void createImageBitmap(video, { resizeWidth: THUMB_WIDTH, resizeHeight: THUMB_HEIGHT, resizeQuality: "medium" })
      .then((image) => {
        if (ended) {
          image.close();
          return;
        }
        const frame: CalibrationFrame = { stampMs, motion, image };
        rolling.push(frame);
        for (const hit of hits) {
          if (inKeepWindow(frame, hit.onsetMs)) {
            hit.frames.push(frame);
            kept.add(frame);
          }
        }
        prune(stampMs);
      })
      .catch(() => {});

    const lastHit = hits[hits.length - 1];
    if (hits.length >= CALIBRATION_HITS && lastHit && stampMs > lastHit.onsetMs + HIT_KEEP_AFTER_MS + 80) {
      resolveDone();
    }
  };

  try {
    await video.play();
  } catch (error) {
    ended = true;
    unsubscribe();
    window.clearTimeout(timeout);
    await api.finish({ discard: true }).catch(() => {});
    stopCamera();
    throw error;
  }
  frameCallback = video.requestVideoFrameCallback(onFrame);

  let closing: Promise<void> | null = null;
  const close = () => {
    closing ??= (async () => {
      ended = true;
      window.clearTimeout(timeout);
      resolveDone();
      if (frameCallback) video.cancelVideoFrameCallback(frameCallback);
      unsubscribe();
      video.srcObject = null;
      stopCamera();
      await api.finish({ discard: true }).catch(() => {});
    })();
    return closing;
  };

  return {
    stream,
    mode,
    done,
    live: () => ({
      hits: hits.length,
      level: recentLevel(envelope),
      motion: Math.min(1, lastMotion / MOTION_FULL_SCALE),
    }),
    async finish() {
      await close();
      for (const frame of rolling) if (!kept.has(frame)) frame.image.close();
      rolling = [];
      return {
        hits: hits.map((hit) => {
          const found = hitFrame(hit.onsetMs, samples);
          return {
            onsetMs: hit.onsetMs,
            frames: [...hit.frames].sort((a, b) => a.stampMs - b.stampMs),
            autoDelayMs: found ? Math.round(found.stampMs - hit.onsetMs) : null,
          };
        }),
        envelope,
        mode,
        frameMs: typicalFrameMs(samples),
      };
    },
    cancel() {
      void close();
      for (const frame of rolling) frame.image.close();
      for (const frame of kept) frame.image.close();
      rolling = [];
      kept.clear();
    },
  };
}

/** Gives back the memory a measurement's pictures hold. */
export function releaseCalibration(result: CalibrationResult | null): void {
  for (const hit of result?.hits ?? []) for (const frame of hit.frames) frame.image.close();
}
