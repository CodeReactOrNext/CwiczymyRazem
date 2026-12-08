import {
  captureLatencySec,
  createTakeContext,
  ensureCaptureLatency,
  keepAlive,
  openPageCapture,
  stopStream,
} from "feature/takes/services/pageCapture";

import {
  evenHits,
  type HeardChunk,
  heardShare,
  layOnVideo,
  type VideoReading,
} from "../utils/heardVideo";
import { ANALYSIS_RATE, decimate } from "../utils/recordingFeatures";
import { analyzeSamples, type RecordingData } from "./recordingAnalysis";
import type { SyncVideo } from "./syncPlayer";

/**
 * A video's waveform and hits, got by playing it once and listening.
 *
 * A YouTube player's sound can't be read from the page, and nothing is
 * downloaded: the app hears its own window, the way a take records its backing.
 * What was heard is only measured — the outline and the hits are kept, the
 * sound is dropped as soon as they are known, and the tool goes on playing the
 * video itself.
 */

export type VideoFeatures = Pick<
  RecordingData,
  "duration" | "peaks" | "onsets"
>;

/** Stamps its chunks with the audio clock, which the video's position is read against too. */
const LISTEN_WORKLET = `
class VideoListen extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.held = new Float32Array(options.processorOptions.chunkFrames);
    this.fill = 0;
    this.t = 0;
  }
  process(inputs) {
    const channels = inputs[0] || [];
    if (this.fill === 0) this.t = currentTime;
    for (let i = 0; i < 128; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      this.held[this.fill + i] = channels.length ? sum / channels.length : 0;
    }
    this.fill += 128;
    if (this.fill >= this.held.length) {
      this.port.postMessage({ t: this.t, samples: this.held.slice() });
      this.fill = 0;
    }
    return true;
  }
}
registerProcessor("video-listen", VideoListen);
`;

const READ_EVERY_MS = 100;
/** Loading, an ad, a click on pause: past this the video isn't coming back by itself. */
const GIVE_UP_AFTER_MS = 20_000;
/** Below this the video was muted, or its sound went somewhere the app can't hear. */
const SILENCE = 0.003;
/** A video cut short is still worth its waveform, but not half of one. */
const ENOUGH = 0.9;

export type ListeningProblem = "silent" | "stopped";

export class ListeningError extends Error {
  constructor(readonly problem: ListeningProblem) {
    super(problem);
  }
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Plays the video from its start and listens to the end. Rejects with the signal's reason when aborted. */
export async function listenToVideo(
  video: SyncVideo,
  durationSec: number,
  {
    signal,
    onProgress,
  }: {
    signal: AbortSignal;
    onProgress: (sec: number) => void;
  },
): Promise<VideoFeatures> {
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  const chunks: HeardChunk[] = [];
  const readings: VideoReading[] = [];
  let factor = 1;
  try {
    stream = await openPageCapture(false);
    signal.throwIfAborted();
    context = await createTakeContext(null);
    const url = URL.createObjectURL(
      new Blob([LISTEN_WORKLET], { type: "application/javascript" }),
    );
    await context.audioWorklet
      .addModule(url)
      .finally(() => URL.revokeObjectURL(url));
    const source = context.createMediaStreamSource(
      new MediaStream(stream.getAudioTracks()),
    );
    // Before the video plays: the measurement makes a sound of its own.
    await ensureCaptureLatency(context, source);
    signal.throwIfAborted();

    factor = Math.max(1, Math.round(context.sampleRate / ANALYSIS_RATE));
    const listener = new AudioWorkletNode(context, "video-listen", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      // A whole number of kept samples to a chunk, whatever the factor.
      processorOptions: { chunkFrames: 128 * 8 * factor },
    });
    listener.port.onmessage = (event: MessageEvent<HeardChunk>) =>
      chunks.push({
        t: event.data.t,
        samples: decimate(event.data.samples, factor),
      });
    source.connect(listener);
    keepAlive(context, listener);

    video.start(0, 1);
    let movedAt = Date.now();
    for (;;) {
      await wait(READ_EVERY_MS);
      signal.throwIfAborted();
      const reading = await video.read();
      const t = context.currentTime;
      // Right after the seek the player may still report where it was before.
      const isUnderWay = readings.length > 0 || (reading?.sec ?? 0) < 3;
      if (reading?.state === "playing" && isUnderWay) {
        const last = readings[readings.length - 1];
        if (!last || reading.sec > last.sec) {
          movedAt = Date.now();
          readings.push({ t, sec: reading.sec });
          onProgress(reading.sec);
        }
        if (reading.sec >= durationSec - 0.3) break;
      }
      if (reading?.state === "ended" && readings.length) break;
      if (Date.now() - movedAt > GIVE_UP_AFTER_MS) break;
    }
    // The last of the sound is still on its way through the capture.
    await wait(captureLatencySec() * 1000 + 150);
    listener.port.onmessage = null;
  } finally {
    video.pause();
    stopStream(stream);
    void context?.close().catch(() => {});
  }

  const sampleRate = context.sampleRate / factor;
  const heard = layOnVideo(chunks, readings, {
    latencySec: captureLatencySec(),
    durationSec,
    sampleRate,
  });
  if (!heard.some((sample) => Math.abs(sample) > SILENCE))
    throw new ListeningError("silent");
  if (heardShare(readings, durationSec) < ENOUGH)
    throw new ListeningError("stopped");
  const { peaks, onsets } = await analyzeSamples(heard, sampleRate);
  return { duration: durationSec, peaks, onsets: evenHits(onsets) };
}
