import type { TempoAnchor } from "feature/backingTrack/utils/tempoMap";
import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";

/**
 * A sync made in the tab sync tool, as a challenge song keeps it. The tool
 * lines the tab up with a recording on the admin's computer, the run plays a
 * YouTube video: both must be the same performance. A video that only starts
 * earlier or later is fixed by moving the start.
 */

/** Far above any song's bar count — a bound for what the API stores. */
export const MAX_TEMPO_ANCHORS = 2000;

/**
 * Bar 1 may sit before the video starts — a tab that opens with a count-in or
 * empty bars the band never played. The same bound as the sync tool's.
 */
export const EARLIEST_START_MS = -30_000;

export interface PlayAlongSync {
  /** Where the tab's beat 0 sits in the recording. */
  offsetMs: number;
  /** The tab's own tempo; the recording's real tempo is in the anchors. */
  bpm: number;
  tempoAnchors: TempoAnchor[];
  /** One pass of the tab along the recording, in seconds. */
  durationSec: number;
}

const round = (value: number, places: number) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

/** What a challenge song takes over from the sync tool's saved alignment. */
export const playAlongSyncFrom = (
  alignment: { offsetMs: number; sourceBpm: number; tempoAnchors?: readonly TempoAnchor[] },
  totalBeats: number,
): PlayAlongSync => {
  const tempoAnchors = [...(alignment.tempoAnchors ?? [])];
  const map = createRecordingTempoMap({
    anchors: tempoAnchors,
    offsetMs: alignment.offsetMs,
    sourceBpm: alignment.sourceBpm,
  });
  return {
    offsetMs: alignment.offsetMs,
    bpm: alignment.sourceBpm,
    tempoAnchors,
    durationSec: round(map.secForBeat(totalBeats) - alignment.offsetMs / 1000, 1),
  };
};

/** Anchors as plain numbers, or null when any of them could not be a beat in a recording. */
export const cleanTempoAnchors = (value: unknown): TempoAnchor[] | null => {
  if (!Array.isArray(value) || value.length > MAX_TEMPO_ANCHORS) return null;
  const anchors = value.map((anchor: { beat?: unknown; sec?: unknown } | null) => ({
    beat: Number(anchor?.beat),
    sec: Number(anchor?.sec),
  }));
  const usable = anchors.every(
    (anchor) =>
      Number.isFinite(anchor.beat) &&
      anchor.beat > 0 &&
      Number.isFinite(anchor.sec) &&
      anchor.sec >= EARLIEST_START_MS / 1000,
  );
  return usable ? anchors : null;
};

/** Every anchor moved with the start, so a nudge keeps the whole curve in place. */
export const shiftTempoAnchors = (anchors: readonly TempoAnchor[], deltaMs: number): TempoAnchor[] =>
  anchors.map((anchor) => ({ beat: anchor.beat, sec: round(anchor.sec + deltaMs / 1000, 4) }));

/** The most one nudge moves a start — past that it is a different sync, not a correction. */
export const MAX_NUDGE_MS = 5000;

/**
 * The tab's start moved by `deltaMs`, with the sync's pins moved by as much,
 * so the tempo curve keeps its shape.
 */
export const nudgePlayAlongStart = <T extends { offsetMs: number; tempoAnchors?: readonly TempoAnchor[] }>(
  value: T,
  deltaMs: number,
): T => {
  const offsetMs = Math.max(EARLIEST_START_MS, round(value.offsetMs + deltaMs, 1));
  if (!value.tempoAnchors?.length) return { ...value, offsetMs };
  return { ...value, offsetMs, tempoAnchors: shiftTempoAnchors(value.tempoAnchors, offsetMs - value.offsetMs) };
};

/**
 * How far a synced tab has to move to meet taps on its first beats, in ms: tap
 * `i` belongs on beat `i`, and the mean evens out a nervous finger. For a video
 * that starts at another moment than the recording the sync was made on.
 */
export const startShiftFromTaps = (
  tapsSec: readonly number[],
  secForBeat: (beat: number) => number,
): number | null => {
  if (tapsSec.length === 0) return null;
  const misses = tapsSec.map((tap, beat) => tap - secForBeat(beat));
  return Math.round((misses.reduce((sum, miss) => sum + miss, 0) / misses.length) * 1000);
};
