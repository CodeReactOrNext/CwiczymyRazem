import type { TempoAnchor } from "feature/backingTrack/utils/tempoMap";

import type { Onset } from "./recordingFeatures";
import { fitScore, SIGMA } from "./syncFit";
import { syncMap, type SyncState, tabTempoState } from "./syncState";
import type { TabTimeline } from "./tabTimeline";

/**
 * Lines a whole tab up with a whole song at once.
 *
 * followBars walks from bar 1 and stops at the first bar it can't hear; a
 * backing without its guitar, or a band that breathes, stops it early. Here
 * every bar may sit a little earlier or later than the tab's own tempo puts it,
 * and one path through all of them is chosen: the one whose notes meet the most
 * hits while the band strays from the tab's speed the least. A quiet bar costs nothing, the
 * bars around it carry the path across.
 */

/** How finely a bar's place is searched. */
const STEP_SEC = 0.006;
const GRID_SEC = 0.002;
/** The furthest from the tab's own speed a bar may be played. */
const MAX_BEND = 0.08;
/** Off that speed by this much is ordinary; the price grows with its square. */
const USUAL_BEND = 0.012;
/** Low enough for a band that breathes; between 0.03 and 0.35 real songs came out much the same. */
const BEND_PRICE = 0.05;
/** A bar packed with notes says no more about where it is than one with eight. */
const FULL_BAR = 8;
/** A pin is left out when the ones around it put its bar this close anyway. */
const PIN_TOLERANCE_SEC = 0.01;
/** Bars a tab may open with before the recording does. */
const LEAD_IN_BARS = 2;

/** At most `count` of them, spread evenly. */
const spread = <T>(items: readonly T[], count: number): T[] => {
  if (items.length <= count) return [...items];
  return Array.from(
    { length: count },
    (_, i) => items[Math.floor((i * items.length) / count)],
  );
};

/**
 * The one speed, against the tab's own, at which its beats keep meeting hits
 * from the start of the song to its end. Right to a few hundredths of a percent
 * for a band that played to a click, a fair average for one that didn't.
 */
export function steadySpeed(
  timeline: TabTimeline,
  onsets: readonly Onset[],
  durationSec: number,
): number {
  const shape = syncMap(tabTempoState(timeline, 0));
  const points = spread(timeline.checkpoints.flat(), 320).map((beat) =>
    shape.secForBeat(beat),
  );
  if (points.length < 16 || !onsets.length) return 1;
  const beatSec = 60 / timeline.tempo;
  const from = Math.max(
    0,
    (durationSec - shape.secForBeat(timeline.totalBeats)) / 2,
  );
  let best = { score: -1, speed: 1 };
  for (let speed = 0.94; speed <= 1.06; speed += 0.00015) {
    const secs = points.map((sec) => sec / speed);
    for (let phase = from; phase <= from + beatSec; phase += 0.016) {
      const score = fitScore(onsets, secs, phase);
      if (score > best.score) best = { score, speed };
    }
  }
  return best.speed;
}

/** How well a note lands at every moment of the recording (syncFit's landing), less what any moment scores. */
function landingGrid(onsets: readonly Onset[], durationSec: number) {
  const grid = new Float32Array(Math.ceil(durationSec / GRID_SEC) + 1);
  const reach = Math.ceil((SIGMA * 3) / GRID_SEC);
  for (const onset of onsets) {
    const at = Math.round(onset.t / GRID_SEC);
    for (let k = -reach; k <= reach; k++) {
      if (at + k < 0 || at + k >= grid.length) continue;
      const d = ((at + k) * GRID_SEC - onset.t) / SIGMA;
      const v = (0.35 + 0.65 * onset.s) * Math.exp(-d * d);
      if (v > grid[at + k]) grid[at + k] = v;
    }
  }
  let sum = 0;
  for (const value of grid) sum += value;
  const mean = sum / grid.length;
  return (sec: number) => {
    const i = Math.round(sec / GRID_SEC);
    return (i >= 0 && i < grid.length ? grid[i] : 0) - mean;
  };
}

interface Path {
  score: number;
  /** Where each bar line falls, the tab's last line included. */
  lines: number[];
}

/** The best path of bars around the tab at one speed. */
function bestPath(
  timeline: TabTimeline,
  land: (sec: number) => number,
  speed: number,
  durationSec: number,
  placed: ReadonlyMap<number, number>,
): Path {
  const { bars } = timeline;
  const n = bars.length;
  const map = syncMap(tabTempoState(timeline, 0, speed));
  const lineBeat = (i: number) =>
    i === n ? timeline.totalBeats : bars[i].startBeat;
  const line = Array.from({ length: n + 1 }, (_, i) =>
    map.secForBeat(lineBeat(i)),
  );
  const fixed = Array.from({ length: n + 1 }, (_, i) => {
    const sec = placed.get(lineBeat(i));
    return sec === undefined ? null : sec - line[i];
  });

  const room = durationSec - line[n];
  const barSec = line[1] - line[0];
  const shifts = fixed.filter((shift): shift is number => shift !== null);
  const lo = Math.min(Math.min(0, room) - LEAD_IN_BARS * barSec, ...shifts) - 1;
  const hi = Math.max(Math.max(0, room) + LEAD_IN_BARS * barSec, ...shifts) + 1;
  const states = Math.ceil((hi - lo) / STEP_SEC) + 1;

  let previous = new Float64Array(states);
  const cameFrom: Int16Array[] = [];
  for (let i = 0; i < n; i++) {
    const length = line[i + 1] - line[i];
    const reach = Math.max(1, Math.round((MAX_BEND * length) / STEP_SEC));
    const secs = (timeline.checkpoints[i] ?? []).map((beat) =>
      map.secForBeat(beat),
    );
    const weight = secs.length ? Math.min(1, FULL_BAR / secs.length) : 0;
    const pinned = fixed[i];
    const current = new Float64Array(states).fill(-Infinity);
    const from = new Int16Array(states);
    for (let s = 0; s < states; s++) {
      const shift = lo + s * STEP_SEC;
      if (pinned !== null && Math.abs(shift - pinned) > STEP_SEC) continue;
      let best = i === 0 ? 0 : -Infinity;
      if (i > 0) {
        const last = Math.min(states - 1, s + reach);
        for (let p = Math.max(0, s - reach); p <= last; p++) {
          const bend = ((s - p) * STEP_SEC) / length / USUAL_BEND;
          const score = previous[p] - BEND_PRICE * bend * bend;
          if (score > best) {
            best = score;
            from[s] = p - s;
          }
        }
      }
      if (best === -Infinity) continue;
      let landed = 0;
      for (const sec of secs) landed += land(sec + shift);
      current[s] = best + landed * weight;
    }
    cameFrom.push(from);
    previous = current;
  }

  let at = 0;
  for (let s = 1; s < states; s++) if (previous[s] > previous[at]) at = s;
  const score = previous[at];
  const shift = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    shift[i] = lo + at * STEP_SEC;
    at += cameFrom[i][at];
  }
  // A bar's shift is its middle's: a line lies halfway between two of them, and
  // the first and the last half a bar further on the same slope.
  const before = shift[0] * 1.5 - (shift[1] ?? shift[0]) * 0.5;
  const after = shift[n - 1] * 1.5 - (shift[n - 2] ?? shift[n - 1]) * 0.5;
  const lines = line.map((sec, i) => {
    const own = fixed[i];
    if (own !== null) return sec + own;
    if (i === 0) return sec + before;
    if (i === n) return sec + after;
    return sec + (shift[i - 1] + shift[i]) / 2;
  });
  return { score, lines };
}

/**
 * The whole tab on the whole recording. `placed` are beats a person put where
 * they belong, bar 1 as beat 0; the path goes through them, so one bar put
 * right is enough to bring a song that fits itself a beat late back.
 */
export function syncWholeSong(
  timeline: TabTimeline,
  onsets: readonly Onset[],
  durationSec: number,
  placed: readonly TempoAnchor[] = [],
): SyncState {
  const { bars, totalBeats } = timeline;
  const n = bars.length;
  const base = tabTempoState(timeline, 0);
  if (!n || !onsets.length) return base;

  const land = landingGrid(onsets, durationSec);
  const at = new Map(placed.map((anchor) => [anchor.beat, anchor.sec]));
  const speeds = [1, steadySpeed(timeline, onsets, durationSec)];
  const best = speeds
    .map((speed) => bestPath(timeline, land, speed, durationSec, at))
    // Pins further apart than a band can bend leave no path at all.
    .filter((path) => Number.isFinite(path.score))
    .reduce<Path | null>((a, b) => (a && a.score >= b.score ? a : b), null);
  if (!best) return base;

  const beatOf = (i: number) => (i === n ? totalBeats : bars[i].startBeat);
  const fits = (a: number, b: number) => {
    for (let m = a + 1; m < b; m++) {
      const share = (beatOf(m) - beatOf(a)) / (beatOf(b) - beatOf(a));
      const sec = best.lines[a] + (best.lines[b] - best.lines[a]) * share;
      if (Math.abs(sec - best.lines[m]) > PIN_TOLERANCE_SEC) return false;
    }
    return true;
  };
  const round = (sec: number) => Math.round(sec * 10000) / 10000;
  const anchors: TempoAnchor[] = placed
    .filter((anchor) => anchor.beat > 0)
    .map((anchor) => ({ ...anchor }));
  let from = 0;
  for (let i = 1; i <= n; i++) {
    const isPlaced = at.has(beatOf(i));
    if (!isPlaced && i < n && fits(from, i + 1)) continue;
    if (!isPlaced) anchors.push({ beat: beatOf(i), sec: round(best.lines[i]) });
    from = i;
  }
  anchors.sort((a, b) => a.beat - b.beat);
  return { offsetSec: round(best.lines[0]), bpm: base.bpm, anchors };
}
