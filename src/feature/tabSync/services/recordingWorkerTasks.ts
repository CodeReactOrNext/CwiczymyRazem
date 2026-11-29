import {
  ANALYSIS_RATE,
  buildPeaks,
  decimate,
  detectOnsets,
  downmix,
  type Onset,
  type WaveformPeaks,
} from "../utils/recordingFeatures";
import { timeStretch } from "../utils/timeStretch";

/** The work the sync tool sends off the main thread, shared by the worker and its fallback. */

export type WorkerTask =
  | { kind: "analyze"; channels: Float32Array[]; sampleRate: number }
  | {
      kind: "stretch";
      samples: Float32Array;
      sampleRate: number;
      rate: number;
    };

export interface AnalyzeResult {
  mono: Float32Array;
  peaks: WaveformPeaks;
  onsets: Onset[];
}

export type WorkerResult = AnalyzeResult | Float32Array;

export function runTask(task: WorkerTask): {
  result: WorkerResult;
  transfer: Transferable[];
} {
  if (task.kind === "stretch") {
    const out = timeStretch(task.samples, task.rate, task.sampleRate);
    return { result: out, transfer: [out.buffer] };
  }
  const mono = downmix(task.channels);
  const factor = Math.max(1, Math.round(task.sampleRate / ANALYSIS_RATE));
  const analysis = decimate(mono, factor);
  const rate = task.sampleRate / factor;
  const peaks = buildPeaks(analysis, rate);
  const onsets = detectOnsets(analysis, rate);
  return {
    result: { mono, peaks, onsets },
    transfer: [
      mono.buffer,
      peaks.peak.buffer,
      peaks.rms.buffer,
      peaks.coarsePeak.buffer,
      peaks.coarseRms.buffer,
    ],
  };
}
