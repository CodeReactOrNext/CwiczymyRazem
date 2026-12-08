import type {
  RecordingTempoMap,
  TempoAnchor,
} from "feature/backingTrack/utils/tempoMap";

import type { Onset } from "./recordingFeatures";
import { onsetIndexFrom } from "./recordingFeatures";
import { syncMap, type SyncState, tabTempoState } from "./syncState";
import type { TabTimeline } from "./tabTimeline";

/**
 * How well the tab lines up with the recording, and the two helpers built on
 * it: a first guess at bar 1 and the tempo, and following the band bar by bar.
 *
 * A moment of the tab "lands" when the recording has a hit close to it. Each
 * one scores by how close (a bell 15 ms wide) and how strong the hit is, so a
 * kick right on the beat counts for more than a hi-hat nearby.
 */

export const SIGMA = 0.015;
const REACH = SIGMA * 3;

function landing(onsets: readonly Onset[], t: number): number {
  const i = onsetIndexFrom(onsets, t - REACH);
  let best = 0;
  for (let j = i; j < onsets.length && onsets[j].t <= t + REACH; j++) {
    const d = (onsets[j].t - t) / SIGMA;
    const v = (0.35 + 0.65 * onsets[j].s) * Math.exp(-d * d);
    if (v > best) best = v;
  }
  return best;
}

/** Average landing of a set of moments, 0–1. */
export function fitScore(
  onsets: readonly Onset[],
  secs: readonly number[],
  shift = 0,
): number {
  if (!secs.length) return 0;
  let sum = 0;
  for (const sec of secs) sum += landing(onsets, sec + shift);
  return sum / secs.length;
}

export type BarFit = "ok" | "off" | null;

/** Below this nothing fits the bar anywhere near — it is simply out. */
const MIN_FIT = 0.22;
const SEARCH_SEC = 0.16;
const SEARCH_STEP = 0.005;

/**
 * One bar's verdict: in sync when no nearby shift of it fits clearly better.
 *
 * Comparing against the best shift rather than a fixed bar is what makes this
 * work on real recordings. A dense one (hi-hats on every sixteenth) puts some
 * hit near almost any moment, and a backing with no guitar in it leaves the
 * guitar's notes with nothing to hit, but both affect every position alike.
 * Only a clearly better spot close by says the bar is out.
 *
 * No verdict where the recording is quiet over the bar (a held chord, a break):
 * there is nothing to hear it against.
 */
export function barFit(
  onsets: readonly Onset[],
  secs: readonly number[],
  span: { from: number; to: number },
): BarFit {
  if (!secs.length) return null;
  let hits = 0;
  for (
    let j = onsetIndexFrom(onsets, span.from);
    j < onsets.length && onsets[j].t < span.to;
    j++
  ) {
    if (onsets[j].s >= 0.12) hits++;
  }
  if (hits < Math.max(2, Math.ceil(secs.length * 0.25))) return null;
  const current = fitScore(onsets, secs);
  let best = current;
  for (
    let shift = -SEARCH_SEC;
    shift <= SEARCH_SEC + 1e-9;
    shift += SEARCH_STEP
  ) {
    const score = fitScore(onsets, secs, shift);
    if (score > best) best = score;
  }
  if (best < MIN_FIT) return "off";
  // 0.5 of the best is an average miss of about 12 ms — closer than anyone hears.
  return current >= best * 0.5 ? "ok" : "off";
}

/** Every bar's verdict, or only those from `from` to `to` (others are copied from `previous`). */
export function barHealth(
  timeline: TabTimeline,
  map: RecordingTempoMap,
  onsets: readonly Onset[],
  range?: { from: number; to: number; previous: readonly BarFit[] },
): BarFit[] {
  const out: BarFit[] = range
    ? [...range.previous]
    : new Array(timeline.bars.length).fill(null);
  const from = range ? Math.max(0, range.from) : 0;
  const to = range
    ? Math.min(timeline.bars.length - 1, range.to)
    : timeline.bars.length - 1;
  for (let i = from; i <= to; i++) {
    const bar = timeline.bars[i];
    const beats = timeline.checkpoints[i] ?? [];
    out[i] = barFit(
      onsets,
      beats.map((beat) => map.secForBeat(beat)),
      {
        from: map.secForBeat(bar.startBeat),
        to: map.secForBeat(bar.startBeat + bar.beats),
      },
    );
  }
  return out;
}

/** Moments of the tab from `fromBeat` up to (not including) `toBeat`. */
function checkpointsBetween(
  timeline: TabTimeline,
  fromBeat: number,
  toBeat: number,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < timeline.bars.length; i++) {
    const bar = timeline.bars[i];
    if (bar.startBeat >= toBeat) break;
    if (bar.startBeat + bar.beats <= fromBeat) continue;
    for (const beat of timeline.checkpoints[i] ?? [])
      if (beat >= fromBeat && beat < toBeat) out.push(beat);
  }
  return out;
}

/**
 * Where bar 1 most likely is, and how fast the band plays against the tab.
 *
 * The first strong hits are each tried as the tab's first note, with the tab's
 * own tempo curve stretched ±15%; the pair that lands most of the first bars'
 * notes on the strongest first hit wins. Returns the tab at its own tempo from the first hit when nothing
 * fits — the player sees the tab and drags bar 1 themselves.
 */
export function initialGuess(
  timeline: TabTimeline,
  onsets: readonly Onset[],
): SyncState {
  const firstBeat = timeline.checkpoints.find((list) => list.length)?.[0] ?? 0;
  const strong = onsets.filter((onset) => onset.s >= 0.3).slice(0, 12);
  if (!strong.length) return tabTempoState(timeline, onsets[0]?.t ?? 0);

  const spanBeats = Math.min(timeline.totalBeats, firstBeat + 16);
  const probe = checkpointsBetween(timeline, firstBeat, spanBeats);
  let best = { score: -1, offset: strong[0].t, scale: 1 };
  for (let scale = 0.85; scale <= 1.15 + 1e-9; scale += 0.001) {
    const shape = syncMap(tabTempoState(timeline, 0, scale));
    const firstSec = shape.secForBeat(firstBeat);
    const rel = probe.map((beat) => shape.secForBeat(beat));
    strong.forEach((candidate, order) => {
      const offset = candidate.t - firstSec;
      // A tab whose every eighth has a hit fits an eighth late almost as well.
      // The band starts with a hit worth the name, and earlier beats later.
      const score =
        fitScore(onsets, rel, offset) *
        (0.6 + 0.4 * candidate.s) *
        (1 - order * 0.002);
      if (score > best.score + 1e-9) best = { score, offset, scale };
    });
  }
  const state = tabTempoState(timeline, best.offset, best.scale);
  return { ...state, offsetSec: Math.round(state.offsetSec * 10000) / 10000 };
}

export interface FollowResult {
  state: SyncState;
  /** Bar (0-based) where following gave up, or null when it reached the end. */
  stoppedAt: number | null;
  /** Bars it placed a pin on. */
  pinned: number;
}

const FIT_TOLERANCE = 0.01;

/**
 * Follows the band bar by bar from bar 1 and keeps the fewest pins that hold
 * every followed bar within 10 ms.
 *
 * Each bar's end is searched within ±8% of where the last bars' tempo puts
 * it, scoring the bar's own notes and the next bar's first beat. A bar where no
 * spot stands out (a held chord, a break) stops it: guessing past that point
 * would pin bars to the wrong hits. Pins the player placed are kept as they are
 * and restart the following after a stop, so fixing the bar it stopped at and
 * running it again carries on from there.
 */
export function followBars(
  timeline: TabTimeline,
  onsets: readonly Onset[],
  state: SyncState,
  manualBeats: ReadonlySet<number>,
): FollowResult {
  const bars = timeline.bars;
  const n = bars.length;
  const manual = new Map<number, number>();
  for (const anchor of state.anchors)
    if (manualBeats.has(anchor.beat)) manual.set(anchor.beat, anchor.sec);

  const startMap = syncMap(state);
  // Downbeat of bar i, i = 0..n (n is the tab's last line).
  const downs: (number | null)[] = new Array(n + 1).fill(null);
  const ok: boolean[] = new Array(n + 1).fill(false);
  downs[0] = state.offsetSec;
  ok[0] = true;
  // Seconds per quarter note against the tab's own tempo: the band's speed.
  let scale =
    ((60 / startMap.bpmAtBeat(0)) * (timeline.tempo * (bars[0]?.ratio ?? 1))) /
    60;
  let stoppedAt: number | null = null;
  let following = true;

  for (let i = 0; i < n; i++) {
    const bar = bars[i];
    const endBeat = bar.startBeat + bar.beats;
    const start = downs[i];
    const pinnedEnd = manual.get(endBeat);
    if (pinnedEnd !== undefined) {
      if (start !== null && ok[i])
        scale =
          (pinnedEnd - start) /
          ((bar.beats * 60) / (timeline.tempo * bar.ratio));
      downs[i + 1] = pinnedEnd;
      ok[i + 1] = true;
      following = true;
      continue;
    }
    if (!following || start === null || !ok[i]) {
      downs[i + 1] = null;
      continue;
    }

    const tabLen = (bar.beats * 60) / (timeline.tempo * bar.ratio);
    const predicted = start + tabLen * scale;
    const len = predicted - start;
    const own = timeline.checkpoints[i] ?? [];
    const next = bars[i + 1];
    const nextOwn = next
      ? (timeline.checkpoints[i + 1] ?? []).filter(
          (beat) => beat < next.startBeat + 1,
        )
      : [];
    const nextTabLen = next ? 60 / (timeline.tempo * next.ratio) : 0;

    let bestEnd = predicted;
    let bestScore = -1;
    let sum = 0;
    let count = 0;
    for (
      let end = predicted - 0.08 * len;
      end <= predicted + 0.08 * len;
      end += 0.004
    ) {
      const secPerBeat = (end - start) / bar.beats;
      const secs = own.map(
        (beat) => start + (beat - bar.startBeat) * secPerBeat,
      );
      const nextPerBeat = nextTabLen * ((end - start) / tabLen);
      for (const beat of nextOwn)
        secs.push(end + (beat - (next?.startBeat ?? 0)) * nextPerBeat);
      const score = fitScore(onsets, secs);
      sum += score;
      count++;
      if (score > bestScore) {
        bestScore = score;
        bestEnd = end;
      }
    }
    const mean = count ? sum / count : 0;
    const confident =
      own.length >= 2 && bestScore >= 0.35 && bestScore >= mean * 1.25;
    if (!confident) {
      stoppedAt = stoppedAt ?? i;
      following = false;
      downs[i + 1] = null;
      continue;
    }
    downs[i + 1] = bestEnd;
    ok[i + 1] = true;
    scale = 0.5 * scale + 0.5 * ((bestEnd - start) / tabLen);
  }

  // Fewest pins: extend a straight stretch until a followed bar falls off it.
  const anchors: TempoAnchor[] = [];
  for (const [beat, sec] of manual) anchors.push({ beat, sec });
  const lineFits = (a: number, b: number): boolean => {
    const sa = downs[a] as number;
    const sb = downs[b] as number;
    const ba = a === n ? timeline.totalBeats : bars[a].startBeat;
    const bb = b === n ? timeline.totalBeats : bars[b].startBeat;
    for (let m = a + 1; m < b; m++) {
      const bm = bars[m].startBeat;
      const t = sa + ((sb - sa) * (bm - ba)) / (bb - ba);
      if (Math.abs(t - (downs[m] as number)) > FIT_TOLERANCE) return false;
    }
    return true;
  };
  const beatOf = (i: number) =>
    i === n ? timeline.totalBeats : bars[i].startBeat;
  let pinned = 0;
  let from = 0;
  for (let i = 1; i <= n; i++) {
    if (!ok[i]) {
      from = -1;
      continue;
    }
    if (from === -1) {
      // A run that starts after a stop starts at a pin the player placed.
      from = i;
      continue;
    }
    if (manual.has(beatOf(i))) {
      from = i;
      continue;
    }
    const runEnds = i === n || !ok[i + 1] || manual.has(beatOf(i + 1));
    if (runEnds || !lineFits(from, i + 1)) {
      anchors.push({ beat: beatOf(i), sec: downs[i] as number });
      pinned++;
      from = i;
    }
  }
  anchors.sort((a, b) => a.beat - b.beat);
  return {
    state: { offsetSec: state.offsetSec, bpm: state.bpm, anchors },
    stoppedAt,
    pinned,
  };
}
