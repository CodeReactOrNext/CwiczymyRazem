import type { BackingAlignment } from "feature/backingTrack/types/backingTrack.types";
import {
  createRecordingTempoMap,
  MAX_TEMPO_BPM,
  MIN_TEMPO_BPM,
  type RecordingTempoMap,
  type TempoAnchor,
} from "feature/backingTrack/utils/tempoMap";

import type { TabTimeline } from "./tabTimeline";

/**
 * Where a tab sits in its recording, as the sync tool edits it: bar 1 at
 * `offsetSec`, and beats pinned to the moments they happen. Between two pins
 * the band holds one tempo; past the last one it keeps the tempo it had. That
 * is the practice session's own model (tempoMap.ts), so what the tool shows is
 * what the session plays.
 */
export interface SyncState {
  offsetSec: number;
  /** Tempo of the recording, used only while nothing past bar 1 is pinned. */
  bpm: number;
  anchors: TempoAnchor[];
}

const round = (sec: number) => Math.round(sec * 10000) / 10000;

export const syncMap = (state: SyncState): RecordingTempoMap =>
  createRecordingTempoMap({
    anchors: state.anchors,
    offsetMs: state.offsetSec * 1000,
    sourceBpm: state.bpm,
  });

export const isPinned = (state: SyncState, beat: number): boolean =>
  beat === 0 || state.anchors.some((anchor) => anchor.beat === beat);

const pointsOf = (state: SyncState): TempoAnchor[] => [
  { beat: 0, sec: state.offsetSec },
  ...state.anchors,
];

/** The pinned points either side of a beat, bar 1 included. */
export function neighboursOf(
  state: SyncState,
  beat: number,
): { prev: TempoAnchor | null; next: TempoAnchor | null } {
  let prev: TempoAnchor | null = null;
  let next: TempoAnchor | null = null;
  for (const point of pointsOf(state)) {
    if (point.beat < beat && (!prev || point.beat > prev.beat)) prev = point;
    if (point.beat > beat && (!next || point.beat < next.beat)) next = point;
  }
  return { prev, next };
}

/** Where a point may go without a stretch running backwards or past 20–400 BPM. */
export function pointLimits(
  state: SyncState,
  beat: number,
): { lo: number; hi: number } {
  const { prev, next } = neighboursOf(state, beat);
  let lo = -Infinity;
  let hi = Infinity;
  if (prev) {
    lo = Math.max(lo, prev.sec + ((beat - prev.beat) * 60) / MAX_TEMPO_BPM);
    hi = Math.min(hi, prev.sec + ((beat - prev.beat) * 60) / MIN_TEMPO_BPM);
  }
  if (next) {
    hi = Math.min(hi, next.sec - ((next.beat - beat) * 60) / MAX_TEMPO_BPM);
    lo = Math.max(lo, next.sec - ((next.beat - beat) * 60) / MIN_TEMPO_BPM);
  }
  // Bar 1 may sit before the recording starts (a tab with a pickup the band
  // never played), but not absurdly far.
  // The desktop store keeps bar 1 within a minute either side of the start.
  if (beat === 0) {
    lo = Math.max(lo, -30);
    hi = Math.min(hi, 60);
  }
  return { lo, hi: Math.max(lo, hi) };
}

/** Pins a beat to a moment, kept inside the limits above. */
export function withPoint(
  state: SyncState,
  beat: number,
  sec: number,
): SyncState {
  const { lo, hi } = pointLimits(state, beat);
  const at = Math.min(hi, Math.max(lo, sec));
  if (beat === 0) return { ...state, offsetSec: at };
  const anchors = state.anchors.filter((anchor) => anchor.beat !== beat);
  anchors.push({ beat, sec: at });
  anchors.sort((a, b) => a.beat - b.beat);
  return { ...state, anchors };
}

/** Lets a pinned beat go; the stretch around it takes one tempo again. */
export function withoutPin(state: SyncState, beat: number): SyncState {
  if (beat === 0) return state;
  // A last pin let go would hand the tail a tempo it never had — keep the
  // tempo the band was playing at, so the bars after it stay put.
  const map = syncMap(state);
  const anchors = state.anchors.filter((anchor) => anchor.beat !== beat);
  const bpm = anchors.length ? state.bpm : map.bpmAtBeat(0);
  return { ...state, bpm, anchors };
}

/** The whole tab moved against the recording, every pin with it. */
export function shiftedBy(state: SyncState, deltaSec: number): SyncState {
  return {
    ...state,
    offsetSec: state.offsetSec + deltaSec,
    anchors: state.anchors.map((anchor) => ({
      beat: anchor.beat,
      sec: anchor.sec + deltaSec,
    })),
  };
}

/**
 * A beat placed by ear, with no waveform to check the rest against.
 *
 * Only the beats in `placed` were put there by a person; the other pins are the
 * tab's own tempo changes, a guess. So the guess bends to the placed beats:
 * between two of them it is stretched to fit, and after the last one it carries
 * on at the speed the band just played. Left where they were, a tempo change
 * two bars on would squeeze every bar tapped before it.
 */
export function placeByEar(
  state: SyncState,
  beat: number,
  sec: number,
  placed: ReadonlySet<number>,
): SyncState {
  const map = syncMap(state);
  const fixed = state.anchors.filter(
    (anchor) => placed.has(anchor.beat) && anchor.beat !== beat,
  );
  const next = fixed.find((anchor) => anchor.beat > beat) ?? null;
  const was = map.secForBeat(beat);
  if (beat === 0) {
    if (!next) return shiftedBy(state, Math.min(60, Math.max(-30, sec)) - was);
  }
  const prev =
    beat === 0
      ? null
      : ([...fixed].reverse().find((anchor) => anchor.beat < beat) ?? {
          beat: 0,
          sec: state.offsetSec,
        });
  const { lo, hi } = pointLimits({ ...state, anchors: fixed }, beat);
  const at = Math.min(hi, Math.max(lo, sec));
  // How much longer the stretch before this beat got; the tail keeps it.
  const stretch =
    prev && was > prev.sec ? (at - prev.sec) / (was - prev.sec) : 1;
  const moved = state.anchors
    .filter((anchor) => anchor.beat !== beat)
    .map((anchor) => {
      if (placed.has(anchor.beat)) return anchor;
      if (anchor.beat < beat) {
        if (!prev || anchor.beat < prev.beat) return anchor;
        return { ...anchor, sec: prev.sec + (anchor.sec - prev.sec) * stretch };
      }
      if (!next) return { ...anchor, sec: at + (anchor.sec - was) * stretch };
      if (anchor.beat > next.beat) return anchor;
      const share = (anchor.sec - was) / (next.sec - was);
      return { ...anchor, sec: at + (next.sec - at) * share };
    });
  if (beat === 0) return { ...state, offsetSec: at, anchors: moved };
  return {
    ...state,
    anchors: [...moved, { beat, sec: at }].sort((a, b) => a.beat - b.beat),
  };
}

/**
 * The tab's own tempo curve, bar 1 at `offsetSec`, every tempo the file writes
 * scaled by `scale` (the band running a little faster or slower than the tab).
 *
 * A file that changes tempo mid-song gets a pin wherever it does, so its slow
 * bridge starts out slow instead of every bar after it being off.
 */
export function tabTempoState(
  timeline: TabTimeline,
  offsetSec: number,
  scale = 1,
): SyncState {
  const base = timeline.tempo * scale;
  const anchors: TempoAnchor[] = [];
  let sec = offsetSec;
  let ratio = timeline.bars[0]?.ratio ?? 1;
  for (const bar of timeline.bars) {
    if (Math.abs(bar.ratio - ratio) > 1e-6 && bar.startBeat > 0) {
      anchors.push({ beat: bar.startBeat, sec });
      ratio = bar.ratio;
    }
    sec += (bar.beats * 60) / (base * bar.ratio);
  }
  if (anchors.length && timeline.totalBeats > 0)
    anchors.push({ beat: timeline.totalBeats, sec });
  return { offsetSec, bpm: base * (timeline.bars[0]?.ratio ?? 1), anchors };
}

/**
 * The stored alignment as the tool edits it.
 *
 * The tool saves a lone pin on the tab's last line to carry the recording's
 * tempo (see alignmentFromState), so a stored alignment with only that pin
 * reads back as a plain tempo — the player never placed it.
 */
export function stateFromAlignment(
  alignment: Pick<BackingAlignment, "offsetMs" | "sourceBpm" | "tempoAnchors">,
  totalBeats: number,
): SyncState {
  const offsetSec = (alignment.offsetMs ?? 0) / 1000;
  const anchors = [...(alignment.tempoAnchors ?? [])]
    .filter(
      (anchor) =>
        Number.isFinite(anchor.beat) &&
        Number.isFinite(anchor.sec) &&
        anchor.beat > 0,
    )
    .sort((a, b) => a.beat - b.beat);
  const bpm = alignment.sourceBpm > 0 ? alignment.sourceBpm : 120;
  if (anchors.length === 1 && Math.abs(anchors[0].beat - totalBeats) < 1e-6) {
    const seconds = anchors[0].sec - offsetSec;
    if (seconds > 0)
      return { offsetSec, bpm: (totalBeats * 60) / seconds, anchors: [] };
  }
  return { offsetSec, bpm, anchors };
}

/**
 * What the session reads.
 *
 * The recording's nominal tempo is always the tab's own: the session starts at
 * the tab's tempo, plays the recording at session tempo ÷ this, and bends the
 * tab by each stretch's tempo ÷ this. So at the default tempo the band plays
 * at its natural speed and the tab follows it. The recording's real tempo then
 * has to live in the pins, so with none placed one goes on the tab's last
 * line.
 */
export function alignmentFromState(
  state: SyncState,
  timeline: Pick<TabTimeline, "totalBeats" | "tempo">,
): Pick<BackingAlignment, "offsetMs" | "sourceBpm" | "tempoAnchors"> {
  const map = syncMap(state);
  const anchors = map.points
    .slice(1)
    .map((point) => ({ beat: point.beat, sec: round(point.sec) }));
  if (!anchors.length && timeline.totalBeats > 0) {
    anchors.push({
      beat: timeline.totalBeats,
      sec: round(map.secForBeat(timeline.totalBeats)),
    });
  }
  return {
    offsetMs: Math.round(state.offsetSec * 10000) / 10,
    sourceBpm: timeline.tempo,
    tempoAnchors: anchors,
  };
}
