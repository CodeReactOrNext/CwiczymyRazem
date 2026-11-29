import type { Onset, WaveformPeaks } from "../utils/recordingFeatures";
import {
  type AnalyzeResult,
  runTask,
  type WorkerResult,
  type WorkerTask,
} from "./recordingWorkerTasks";

/**
 * Turns a recording's bytes into what the sync tool works with: one playable
 * channel, the waveform outline and the hits.
 *
 * Decoding has to happen here (workers have no decoder); everything after it
 * runs in a worker. 32 kHz is plenty to judge sync by ear and keeps a
 * five-minute song near 40 MB.
 */

export const PLAYBACK_RATE = 32000;

export interface RecordingData {
  buffer: AudioBuffer;
  duration: number;
  peaks: WaveformPeaks;
  onsets: Onset[];
}

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (value: WorkerResult) => void; reject: (error: Error) => void }
>();

function getWorker(): Worker | null {
  if (worker || workerFailed || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(
      new URL("./recordingAnalysis.worker.ts", import.meta.url),
    );
    worker.onmessage = (
      event: MessageEvent<{
        id: number;
        ok: boolean;
        result?: WorkerResult;
        error?: string;
      }>,
    ) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.ok && event.data.result) entry.resolve(event.data.result);
      else entry.reject(new Error(event.data.error ?? "Analysis failed"));
    };
    worker.onerror = () => {
      for (const entry of pending.values())
        entry.reject(new Error("Analysis worker stopped"));
      pending.clear();
      worker?.terminate();
      worker = null;
      workerFailed = true;
    };
  } catch {
    workerFailed = true;
    worker = null;
  }
  return worker;
}

function run(
  task: WorkerTask,
  transfer: Transferable[],
): Promise<WorkerResult> {
  const target = getWorker();
  if (!target) return Promise.resolve(runTask(task).result);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    target.postMessage({ id, ...task }, transfer);
  });
}

export async function analyzeRecording(
  bytes: Uint8Array,
): Promise<RecordingData> {
  const decoder = new OfflineAudioContext(1, 1, PLAYBACK_RATE);
  // decodeAudioData takes the buffer over, so it gets a copy of its own.
  const copy = bytes.slice().buffer;
  const decoded = await decoder.decodeAudioData(copy);
  const channels: Float32Array[] = [];
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = new Float32Array(decoded.length);
    decoded.copyFromChannel(channel, c);
    channels.push(channel);
  }
  const result = (await run(
    { kind: "analyze", channels, sampleRate: decoded.sampleRate },
    channels.map((channel) => channel.buffer),
  )) as AnalyzeResult;

  const buffer = new AudioBuffer({
    length: result.mono.length,
    sampleRate: decoded.sampleRate,
    numberOfChannels: 1,
  });
  buffer.copyToChannel(result.mono as Float32Array<ArrayBuffer>, 0);
  return {
    buffer,
    duration: buffer.duration,
    peaks: result.peaks,
    onsets: result.onsets,
  };
}

/** The recording slowed to `rate` (0.5, 0.75) at the same pitch. */
export async function stretchRecording(
  buffer: AudioBuffer,
  rate: number,
): Promise<AudioBuffer> {
  const samples = new Float32Array(buffer.length);
  buffer.copyFromChannel(samples, 0);
  const out = (await run(
    { kind: "stretch", samples, sampleRate: buffer.sampleRate, rate },
    [samples.buffer],
  )) as Float32Array;
  const stretched = new AudioBuffer({
    length: out.length,
    sampleRate: buffer.sampleRate,
    numberOfChannels: 1,
  });
  stretched.copyToChannel(out as Float32Array<ArrayBuffer>, 0);
  return stretched;
}
