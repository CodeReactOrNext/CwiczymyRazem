import type { RecordingTempoMap } from "feature/backingTrack/utils/tempoMap";

import type { Onset, WaveformPeaks } from "./recordingFeatures";
import { COARSE, onsetIndexFrom } from "./recordingFeatures";
import type { BarFit } from "./syncFit";
import {
  barAtBeat,
  firstNoteFrom,
  type TabTimeline,
  type TimelinePart,
} from "./tabTimeline";

/**
 * The sync tool's timeline, drawn on one canvas: a ruler of bars, the
 * recording's waveform, and the tab underneath it on the same clock — every
 * fret number sits exactly where that note will sound.
 *
 * Only what is in view is drawn, notes found by binary search, so a 500-bar
 * song costs the same per frame as a riff. Zoomed far out the numbers become
 * ticks rather than a smear.
 */

export interface TimelineView {
  /** Recording seconds at the left edge of the lane. */
  start: number;
  /** Pixels per second. */
  pps: number;
}

export const RULER_H = 42;
export const GUTTER_W = 50;

export interface TimelineLayout {
  stringGap: number;
  tabTop: number;
  tabH: number;
  waveTop: number;
  waveH: number;
}

export function layoutOf(height: number, strings: number): TimelineLayout {
  let stringGap = 22;
  const minWave = 90;
  while (
    stringGap > 14 &&
    height - (strings * stringGap + 18) - 6 - RULER_H - 22 < minWave
  )
    stringGap -= 1;
  const tabH = strings * stringGap + 18;
  const tabTop = height - tabH - 6;
  const waveTop = RULER_H + 10;
  const waveH = Math.max(40, tabTop - 12 - waveTop);
  return { stringGap, tabTop, tabH, waveTop, waveH };
}

export const secToX = (view: TimelineView, sec: number) =>
  GUTTER_W + (sec - view.start) * view.pps;
export const xToSec = (view: TimelineView, x: number) =>
  view.start + (x - GUTTER_W) / view.pps;

const COLORS = {
  panel: "#0e0e11",
  ruler: "#141418",
  tabBand: "#0b0b0e",
  peak: "#2e2e35",
  rms: "#6b6b75",
  onset: "#4a4a52",
  beat: "#1f1f24",
  bar: "#3a3a42",
  pin: "rgba(250,250,250,0.92)",
  pinBeat: "rgba(250,250,250,0.55)",
  hover: "rgba(250,250,250,0.75)",
  active: "#22d3ee",
  string: "#26262c",
  note: "#f4f4f5",
  noteDim: "#a1a1aa",
  noteNow: "#67e8f9",
  ok: "rgba(16,185,129,0.85)",
  off: "rgba(245,158,11,0.9)",
  number: "#71717a",
  numberPinned: "#fafafa",
  section: "#a1a1aa",
  outside: "rgba(0,0,0,0.35)",
};

const FONT = "Inter, system-ui, -apple-system, sans-serif";

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export interface TimelineScene {
  width: number;
  height: number;
  view: TimelineView;
  map: RecordingTempoMap;
  timeline: TabTimeline;
  part: TimelinePart | null;
  peaks: WaveformPeaks;
  onsets: readonly Onset[];
  health: readonly BarFit[];
  pinned: ReadonlySet<number>;
  /** Recording seconds of the playhead. */
  pos: number;
  playing: boolean;
  /** Line being dragged or selected. */
  activeBeat: number | null;
  hoverBeat: number | null;
  /** The drag sits on a hit. */
  snapped: boolean;
  barLabel: string;
}

/** How many bars a number goes on, so the numbers never touch. */
function numberEvery(barPx: number): number {
  return barPx >= 30
    ? 1
    : barPx >= 15
      ? 2
      : barPx >= 8
        ? 4
        : barPx >= 4
          ? 8
          : 16;
}

export function visibleBeats(
  scene: Pick<TimelineScene, "view" | "map" | "width" | "timeline">,
) {
  const t0 = xToSec(scene.view, GUTTER_W);
  const t1 = xToSec(scene.view, scene.width);
  const from = Math.max(0, Math.floor(scene.map.beatForSec(t0)) - 1);
  const to = Math.min(
    scene.timeline.totalBeats,
    Math.ceil(scene.map.beatForSec(t1)) + 1,
  );
  const beatPx = (60 / scene.map.bpmAtBeat(Math.max(0, from))) * scene.view.pps;
  return { t0, t1, from, to, beatPx };
}

/** Each quarter-note line within the bars that intersect [from, to]. */
function* linesIn(
  timeline: TabTimeline,
  from: number,
  to: number,
  withBeats: boolean,
) {
  const bars = timeline.bars;
  for (let i = barAtBeat(bars, from); i < bars.length; i++) {
    const bar = bars[i];
    if (bar.startBeat > to) break;
    yield { beat: bar.startBeat, isBar: true, barIndex: i };
    if (withBeats) {
      for (let k = 1; k < bar.beats; k++)
        yield { beat: bar.startBeat + k, isBar: false, barIndex: i };
    }
  }
  if (timeline.totalBeats <= to)
    yield { beat: timeline.totalBeats, isBar: true, barIndex: bars.length };
}

export function drawTimeline(
  c: CanvasRenderingContext2D,
  scene: TimelineScene,
  dpr: number,
) {
  const {
    width: W,
    height: H,
    view,
    map,
    timeline,
    part,
    peaks,
    onsets,
  } = scene;
  const L = layoutOf(H, part?.strings ?? 6);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = COLORS.panel;
  c.fillRect(0, 0, W, H);
  c.fillStyle = COLORS.ruler;
  c.fillRect(0, 0, W, RULER_H);
  c.fillStyle = COLORS.tabBand;
  c.fillRect(0, L.tabTop - 6, W, L.tabH + 12);

  const { t0, t1, from, to, beatPx } = visibleBeats(scene);
  c.save();
  c.beginPath();
  c.rect(GUTTER_W, 0, W - GUTTER_W, H);
  c.clip();

  // ── Recording
  const mid = L.waveTop + L.waveH / 2;
  const half = L.waveH / 2 - 4;
  const secPerPx = 1 / view.pps;
  const useCoarse = secPerPx / peaks.blockSec > COARSE * 2;
  const blockSec = useCoarse ? peaks.blockSec * COARSE : peaks.blockSec;
  const peakArr = useCoarse ? peaks.coarsePeak : peaks.peak;
  const rmsArr = useCoarse ? peaks.coarseRms : peaks.rms;
  const cols = Math.ceil(W - GUTTER_W);
  c.fillStyle = COLORS.peak;
  const rmsCols: number[] = [];
  for (let i = 0; i < cols; i++) {
    const s = t0 + i * secPerPx;
    let a = Math.floor(s / blockSec);
    let b = Math.floor((s + secPerPx) / blockSec);
    if (b <= a) b = a + 1;
    if (b <= 0 || a >= peakArr.length) {
      rmsCols.push(0);
      continue;
    }
    a = Math.max(0, a);
    b = Math.min(peakArr.length, b);
    let p = 0;
    let r = 0;
    for (let k = a; k < b; k++) {
      if (peakArr[k] > p) p = peakArr[k];
      if (rmsArr[k] > r) r = rmsArr[k];
    }
    const ph = Math.pow(p, 0.7) * half;
    const rh = Math.min(ph, Math.pow(r, 0.7) * half * 1.15);
    rmsCols.push(rh);
    if (ph > 0.4) c.fillRect(GUTTER_W + i, mid - ph, 1, ph * 2);
  }
  c.fillStyle = COLORS.rms;
  for (let i = 0; i < cols; i++)
    if (rmsCols[i] > 0.4)
      c.fillRect(GUTTER_W + i, mid - rmsCols[i], 1, rmsCols[i] * 2);

  // Hits, once there is room to aim at them.
  if (view.pps >= 140) {
    c.fillStyle = COLORS.onset;
    for (
      let i = onsetIndexFrom(onsets, t0);
      i < onsets.length && onsets[i].t <= t1;
      i++
    ) {
      if (onsets[i].s < 0.2) continue;
      c.fillRect(
        Math.round(secToX(view, onsets[i].t)),
        L.waveTop + L.waveH - 7,
        1,
        7,
      );
    }
  }

  // ── Bar and beat lines
  const showBeats = beatPx >= 14;
  const every = numberEvery(beatPx * 4);
  const { activeBeat, hoverBeat, pinned } = scene;
  for (const line of linesIn(timeline, from, to, showBeats)) {
    const isPinned = pinned.has(line.beat);
    const shown =
      line.isBar &&
      (isPinned ||
        line.barIndex % every === 0 ||
        line.beat === activeBeat ||
        line.beat === hoverBeat);
    if (line.isBar && !shown) continue;
    const x = Math.round(secToX(view, map.secForBeat(line.beat))) + 0.5;
    let color: string;
    let w = 1;
    if (line.beat === activeBeat) {
      color = COLORS.active;
      w = 2;
    } else if (line.beat === hoverBeat) {
      color = COLORS.hover;
      w = line.isBar ? 1.5 : 1;
    } else if (isPinned) {
      color = line.isBar ? COLORS.pin : COLORS.pinBeat;
      w = line.isBar ? 1.5 : 1;
    } else color = line.isBar ? COLORS.bar : COLORS.beat;
    c.fillStyle = color;
    const top = line.isBar ? 4 : RULER_H;
    c.fillRect(x - w / 2, top, w, H - top - 4);
  }

  // Health strip under the ruler.
  const firstBar = barAtBeat(timeline.bars, from);
  for (let i = firstBar; i < timeline.bars.length; i++) {
    const bar = timeline.bars[i];
    if (bar.startBeat > to) break;
    const fit = scene.health[i];
    if (!fit) continue;
    const xa = secToX(view, map.secForBeat(bar.startBeat));
    const xb = secToX(view, map.secForBeat(bar.startBeat + bar.beats));
    c.fillStyle = fit === "ok" ? COLORS.ok : COLORS.off;
    c.fillRect(xa + 1, RULER_H - 4, Math.max(1, xb - xa - 2), 4);
  }

  // Bar numbers, pin heads, sections.
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.font = `600 11.5px ${FONT}`;
  for (let i = firstBar; i < timeline.bars.length; i++) {
    const bar = timeline.bars[i];
    if (bar.startBeat > to) break;
    const isPinned = pinned.has(bar.startBeat);
    if (!isPinned && i % every !== 0 && bar.startBeat !== activeBeat) continue;
    const x = secToX(view, map.secForBeat(bar.startBeat));
    c.fillStyle =
      bar.startBeat === activeBeat
        ? COLORS.active
        : isPinned
          ? COLORS.numberPinned
          : COLORS.number;
    c.fillText(String(i + 1), x + (isPinned ? 10 : 6), 14);
    if (isPinned) {
      c.beginPath();
      c.arc(x, 14, 3.5, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (const beat of pinned) {
    if (
      beat === 0 ||
      timeline.bars[barAtBeat(timeline.bars, beat)]?.startBeat === beat ||
      beat === timeline.totalBeats
    )
      continue;
    const x = secToX(view, map.secForBeat(beat));
    if (x < GUTTER_W - 10 || x > W + 10) continue;
    c.fillStyle = beat === activeBeat ? COLORS.active : COLORS.pinBeat;
    c.beginPath();
    c.arc(x, RULER_H - 11, 2.5, 0, Math.PI * 2);
    c.fill();
  }
  c.font = `500 11.5px ${FONT}`;
  c.fillStyle = COLORS.section;
  for (let i = Math.max(0, firstBar - 40); i < timeline.bars.length; i++) {
    const bar = timeline.bars[i];
    if (bar.startBeat > to) break;
    if (!bar.section) continue;
    const x = secToX(view, map.secForBeat(bar.startBeat));
    if (x < GUTTER_W - 160) continue;
    c.fillText(bar.section, x + 6, 31);
  }

  // Outside the tab the tab band is shaded, so it is plain where it starts.
  const xStart = secToX(view, map.secForBeat(0));
  const xEnd = secToX(view, map.secForBeat(timeline.totalBeats));
  c.fillStyle = COLORS.outside;
  if (xStart > GUTTER_W)
    c.fillRect(GUTTER_W, L.tabTop - 6, xStart - GUTTER_W, L.tabH + 12);
  if (xEnd < W)
    c.fillRect(
      Math.max(GUTTER_W, xEnd),
      L.tabTop - 6,
      W - Math.max(GUTTER_W, xEnd),
      L.tabH + 12,
    );

  // ── Tab
  const strings = part?.strings ?? 6;
  const yOf = (s: number) =>
    L.tabTop + 9 + (s - 1) * L.stringGap + L.stringGap / 2;
  c.fillStyle = COLORS.string;
  for (let s = 1; s <= strings; s++)
    c.fillRect(GUTTER_W, Math.round(yOf(s)), W - GUTTER_W, 1);
  if (part) {
    const asNumbers = beatPx / 2 >= 13;
    const pos = scene.pos;
    c.font = `600 12px ${FONT}`;
    c.textAlign = "center";
    for (
      let i = firstNoteFrom(part.notes, map.beatForSec(t0 - 4));
      i < part.notes.length;
      i++
    ) {
      const note = part.notes[i];
      const sec = map.secForBeat(note.beat);
      const x = secToX(view, sec);
      if (x > W + 30) break;
      if (note.string < 1 || note.string > strings) continue;
      const y = yOf(note.string);
      const now = scene.playing && pos >= sec && pos - sec < 0.16;
      const dim = note.palmMute || note.dead;
      if (!asNumbers) {
        c.fillStyle = now ? COLORS.noteNow : dim ? COLORS.noteDim : COLORS.note;
        c.fillRect(Math.round(x) - 1, y - 5, 2.5, 10);
        continue;
      }
      const label = note.dead ? "x" : String(note.fret);
      const w = c.measureText(label).width + 8;
      if (note.dur >= 1.5) {
        const xe = secToX(view, map.secForBeat(note.beat + note.dur));
        const len = xe - x - w / 2 - 8;
        if (len > 4) {
          c.fillStyle = "#3a3a42";
          c.fillRect(x + w / 2 + 2, y - 1, len, 2);
        }
      }
      c.fillStyle = now ? "rgba(34,211,238,0.16)" : COLORS.tabBand;
      roundRect(c, x - w / 2, y - 8, w, 16, 4);
      c.fill();
      c.fillStyle = now ? COLORS.noteNow : dim ? COLORS.noteDim : COLORS.note;
      c.fillText(label, x, y + 0.5);
    }
  }

  if (scene.snapped && activeBeat !== null) {
    const x = secToX(view, map.secForBeat(activeBeat));
    c.fillStyle = COLORS.active;
    c.beginPath();
    c.arc(x, mid, 4, 0, Math.PI * 2);
    c.fill();
  }

  const px = secToX(view, scene.pos);
  if (px >= GUTTER_W - 1 && px <= W + 1) {
    c.fillStyle = "#fafafa";
    c.fillRect(Math.round(px) - 0.75, 0, 1.5, H);
    c.beginPath();
    c.moveTo(px - 6, 0);
    c.lineTo(px + 6, 0);
    c.lineTo(px, 7);
    c.closePath();
    c.fill();
  }
  c.restore();

  // ── Gutter
  c.fillStyle = COLORS.ruler;
  c.fillRect(0, 0, GUTTER_W, RULER_H);
  c.fillStyle = COLORS.panel;
  c.fillRect(0, RULER_H, GUTTER_W, L.tabTop - 6 - RULER_H);
  c.fillStyle = COLORS.tabBand;
  c.fillRect(0, L.tabTop - 6, GUTTER_W, L.tabH + 12);
  c.fillStyle = COLORS.panel;
  c.fillRect(0, L.tabTop + L.tabH + 6, GUTTER_W, H);
  c.textAlign = "center";
  c.fillStyle = COLORS.number;
  c.font = `600 12px ${FONT}`;
  part?.labels.forEach((label, i) =>
    c.fillText(label, GUTTER_W / 2, yOf(i + 1) + 0.5),
  );
  c.font = `500 11px ${FONT}`;
  c.fillText(scene.barLabel, GUTTER_W / 2, 14);
}

export interface LineHit {
  beat: number;
  isBar: boolean;
}

/** The bar or beat line under the pointer, bars winning near a tie. */
export function hitLine(
  scene: Pick<TimelineScene, "view" | "map" | "width" | "timeline" | "pinned">,
  x: number,
): LineHit | null {
  if (x < GUTTER_W - 2) return null;
  const { view, map, timeline } = scene;
  const at = map.beatForSec(xToSec(view, x));
  const beatPx = (60 / map.bpmAtBeat(Math.max(0, at))) * view.pps;
  const every = numberEvery(beatPx * 4);
  const reach = Math.max(4, Math.ceil(10 / Math.max(beatPx, 0.5)) + 4 * every);
  let best: LineHit | null = null;
  let bestScore = Infinity;
  for (const line of linesIn(
    timeline,
    Math.max(0, at - reach),
    at + reach,
    beatPx >= 24,
  )) {
    if (
      line.isBar &&
      !scene.pinned.has(line.beat) &&
      line.barIndex % every !== 0 &&
      line.barIndex !== timeline.bars.length
    )
      continue;
    const d = Math.abs(secToX(view, map.secForBeat(line.beat)) - x);
    const tolerance = line.isBar ? 8 : 5;
    const score = d - (line.isBar ? 2.5 : 0);
    if (d <= tolerance && score < bestScore) {
      best = { beat: line.beat, isBar: line.isBar };
      bestScore = score;
    }
  }
  return best;
}

export interface SongMapScene {
  width: number;
  height: number;
  duration: number;
  view: TimelineView;
  laneWidth: number;
  map: RecordingTempoMap;
  timeline: TabTimeline;
  health: readonly BarFit[];
  pinnedSecs: readonly number[];
  pos: number;
  /** Outline of the whole song, one value per pixel column (cached by the caller). */
  outline: Float32Array;
}

export function songOutline(
  peaks: WaveformPeaks,
  duration: number,
  width: number,
): Float32Array {
  const cols = Math.max(1, Math.ceil(width));
  const out = new Float32Array(cols);
  const blockSec = peaks.blockSec * COARSE;
  for (let i = 0; i < cols; i++) {
    const a = Math.floor(((i / width) * duration) / blockSec);
    const b = Math.max(
      a + 1,
      Math.floor((((i + 1) / width) * duration) / blockSec),
    );
    let r = 0;
    for (let k = a; k < b && k < peaks.coarseRms.length; k++)
      r = Math.max(r, peaks.coarseRms[k]);
    out[i] = Math.pow(r, 0.7);
  }
  return out;
}

export function drawSongMap(
  c: CanvasRenderingContext2D,
  scene: SongMapScene,
  dpr: number,
) {
  const { width: W, height: H, duration, map, timeline } = scene;
  const sx = (s: number) => (s / duration) * W;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  c.fillStyle = COLORS.panel;
  roundRect(c, 0, 0, W, H, 8);
  c.fill();
  const waveH = H - 16;
  const mid = 4 + waveH / 2;
  c.fillStyle = "#3f3f46";
  for (let i = 0; i < scene.outline.length; i++) {
    const h = scene.outline[i] * (waveH / 2 - 1);
    if (h > 0.3) c.fillRect(i, mid - h, 1, h * 2);
  }
  timeline.bars.forEach((bar, i) => {
    const xa = sx(map.secForBeat(bar.startBeat));
    const xb = sx(map.secForBeat(bar.startBeat + bar.beats));
    const fit = scene.health[i];
    c.fillStyle =
      fit === "ok" ? COLORS.ok : fit === "off" ? COLORS.off : "#27272a";
    c.fillRect(xa + 0.5, H - 8, Math.max(1, xb - xa - 1), 5);
  });
  c.fillStyle = "rgba(250,250,250,0.85)";
  for (const sec of scene.pinnedSecs)
    c.fillRect(Math.round(sx(sec)), 2, 1.5, 5);
  const va = sx(scene.view.start);
  const vb = sx(scene.view.start + scene.laneWidth / scene.view.pps);
  c.fillStyle = "rgba(255,255,255,0.07)";
  c.fillRect(va, 0, vb - va, H);
  c.fillStyle = "rgba(255,255,255,0.28)";
  c.fillRect(va, 0, 1, H);
  c.fillRect(vb - 1, 0, 1, H);
  c.fillStyle = "#fafafa";
  c.fillRect(Math.round(sx(scene.pos)) - 0.5, 0, 1.5, H);
}
