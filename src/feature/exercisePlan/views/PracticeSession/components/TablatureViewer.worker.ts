/// <reference lib="webworker" />

import type { FillStep } from "../utils/fillFeed";
import type { NoteTiming } from "../utils/timingGrade";
import type { BeatCount } from "./beatCounting";
import { beatCountLabels, beatTickPositions } from "./beatCounting";
import { createFramePace, observeFrame, resetFramePace } from "./framePace";
import { addFillSteps, clearLiveFills, createLiveFills, currentTiming, isLiveTiming, liveFillDrawnBeat, liveFillOn } from "./liveNoteFills";
import { applyHitNotes, applyHitPatch, applyMissedNotes, applyMissedPatch, createNoteHitVisualState, resetFrozenNoteState, resetNoteHitVisualState } from "./noteHitVisualState";
import type { PalmMuteRun } from "./palmMuteRuns";
import { palmMuteRuns } from "./palmMuteRuns";
import { staffLineWidth, stringRow } from "./tablatureStringRows";
import { pagedScrollX, pageStarts } from "./tabPaging";
import { clearShapes, drawBar, drawShape, roundedPath, snapToPixel } from "./tabShapes";
import type { BeatXMap } from "./tabSpacing";
import { baseBeatWidth, beatToX, buildBeatXMap, xToBeat } from "./tabSpacing";
import { audioClockNow, createAudioClock, observeAudioClock, resetAudioClock } from "./workerAudioClock";

// ── Layout constants ──────────────────────────────────────────────────────────
// World-space design height of the score. The whole drawing is scaled by
// H / BASE_H so stretching the viewer window enlarges the notation
// proportionally. Keep in sync with TAB_BASE_HEIGHT in useTablatureWorkerBridge.
const BASE_H = 300;
// Vertical gap between strings. Driven by STYLE — the main thread bakes the same
// value into every note's noteY, so the two must never drift apart.
let STRING_SPACING = 32;
// Upside-down staff (low E on the top line). Driven by STYLE — the main thread
// bakes the same order into every note's noteY, so the two must never drift
// apart; everything derived from a string NUMBER here goes through stringRow().
let flipStrings = false;
// Lines on the staff — 4 for a bass tab. Driven by STYLE together with a
// STRING_SPACING spread so the staff keeps its height (staffLineSpacing).
// Everything sized by the staff goes through staffSpan(), never five fixed gaps:
// that only spans six strings, and left a seven-string's last line off the neck.
let stringCount = 6;
// Mirrored board (music running right to left). The flip itself is a CSS
// transform on the canvas element — the worker only needs to know about it so
// the text it draws does not come out backwards (see drawText).
let rightToLeft = false;
// The standing board: the tab holds still a page at a time and the cursor
// crosses it (see tabPaging.ts), instead of sliding under a fixed cursor.
let pagedScroll = false;
// The standing board turns a bar early (STYLE.pageReadAhead — see pageStarts).
let pageReadAhead = false;
// Width (world px) of the pinned left "tuning gutter" that shows each string's
// tuned note. Content is inset by this much when tuning data is present so the
// first notes don't hide behind the labels. Keep in sync with TAB_GUTTER_W in
// useTablatureWorkerBridge.ts.
const GUTTER_W = 36;
/** Thickness of the nut drawn on the gutter's right edge. */
const NUT_W = 6;
/** The ring round the note under the cursor: gap from the head, line width, opacity. */
const ACTIVE_RING_GAP = 3.5;
const ACTIVE_RING_W = 1.5;
const ACTIVE_RING_ALPHA = 0.85;
// Pill geometry. Height and corner radius are overwritten by the PILL_STYLE
// message so the player can pick a note-pill shape; the defaults below mirror
// the "rounded" preset in tablaturePillPresets.ts.
let BLOCK_H = 22;   // pill height
let BLOCK_CORNER = 5;    // rounded corner radius
const BLOCK_GAP = 4;    // gap between consecutive block right edges and next beat
const BLOCK_PAD = 4;    // left padding from beat start
const STAFF_TOP = 62;
const STEM_TOP_Y = 12;
// Noteheads sit low in the lane so the stems get a readable length (~19px).
let RHY_HEAD_Y = STAFF_TOP - 31;
const RHY_HEAD_R = 4;
const RHY_STEM_W = 1.1;
// Picking-direction markers (⊓ / ⋁) sit in the empty strip between the rhythm
// lane's noteheads and the top string, exactly where a printed score puts them.
const PICK_Y = STAFF_TOP - 17;
const PICK_W = 9;
const PICK_H = 8;
const BEAM_H = 2.5;
const BEAM_GAP = 2.5;
// Recomputed from `inkColor` whenever a STYLE message lands (see below), so the
// rhythm lane stays legible on light boards too.
let RHYTHM_COLOR = "rgba(255,255,255,0.6)";
/** Picking markers read as an instruction, so they sit a shade above the rhythm lane. */
let PICK_COLOR = "rgba(255,255,255,0.65)";

// ── User style (driven by the STYLE message; see tablatureSettings.ts) ────────
// The string colours aren't among it: they arrive baked into each note (and into
// the gutter's tiles) by the main thread.
// Scoring feedback colours: solid fill over a sustained note + brighter glow.
let hitFill = "#10b981";
let hitGlow = "#34d399";
/** How long a hit's timing label stays up — a glance, not a verdict. */
const TIMING_LABEL_MS = 700;
/** Board colour. The gutter strip and the played-notes fade paint with it so
 *  scrolled-past notes dissolve into the same background the container shows. */
let bgColor = "#09090b";
/** Colour of everything drawn ON the board (staff, bar lines, rhythm, chord
 *  pills). Inverts to near-black for light boards. White highlights painted on
 *  top of the coloured note pills stay white — they are pill sheen, not ink. */
let inkColor = "#ffffff";
/** Fret-number colour, or "auto" to derive it per pill from that pill's brightness. */
let fretTextColor = "#000000";

// Colour strings are derived from the same few inputs every frame — a handful of
// colours at fixed alphas — so each result is kept: a repeat is a Map lookup,
// with no hex parsing and no new string for the GC. Animated alphas only churn
// their own colour's entries, and every cache is capped.
const COLOR_CACHE_MAX = 64;
const readableInkCache = new Map<string, string>();

/** Black or white, whichever stays readable on `hex`. Rec. 709 luma. */
function readableInk(hex: string): string {
  let ink = readableInkCache.get(hex);
  if (ink !== undefined) return ink;
  if (hex.length !== 7 || hex[0] !== "#") {
    ink = "#000000";
  } else {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? "#000000" : "#ffffff";
  }
  if (readableInkCache.size >= COLOR_CACHE_MAX) readableInkCache.clear();
  readableInkCache.set(hex, ink);
  return ink;
}

/** The `amount`-keyed results kept for `hex` in `cache`, made (and the whole
 *  cache emptied if it has grown too big) when there are none yet. */
function colorEntries(cache: Map<string, Map<number, string>>, hex: string): Map<number, string> {
  let entries = cache.get(hex);
  if (!entries) {
    if (cache.size >= COLOR_CACHE_MAX) cache.clear();
    entries = new Map();
    cache.set(hex, entries);
  } else if (entries.size >= COLOR_CACHE_MAX) {
    entries.clear();
  }
  return entries;
}
/** Multiplier on the 13px fret-number base size. */
let fretFontScale = 1;
// Toggles for optional layers of the score.
let showRhythmLane = true;
let showChordNames = true;
let showMeasureLines = true;
/** "1 e & a" under the staff. */
let showCounting = true;
let showTechniqueLabels = true;
let hitAnimations = true;
/** Timing feedback on the notes — labels and the late fill (STYLE.timingHints). */
let timingHints = true;
/** Head + thin sustain tail (true) or the classic one-block bar (false). */
let noteTails = true;
/**
 * The lite board (STYLE.lite), for devices that can't keep up with the full
 * one: half the frames, and none of the drawing that is only there to look
 * good — tail gradients, string winding, the beat's ripple, the spark and beam
 * on a held note. The notes, the fills and every mark a
 * hit leaves stay exactly where they are. The caller also sends the canvas at
 * a lower resolution and switches hit animations off (see liteTablatureStyle).
 */
let lite = false;
/**
 * Tell the main thread where the cursor stands on the canvas (STYLE.reportCursor),
 * for effects drawn over the board — stage mode's hit sparks. Off by default:
 * nothing else needs it.
 */
let reportCursor = false;
/**
 * The board lies on somebody else's surface (STYLE.seeThrough) — stage mode's
 * glass. What a board of its own does by painting over in the board's colour
 * (the played part, the strip behind the tuning, whatever is outside the loop)
 * is done by wiping the drawing away instead: painted, it was a dark slab with
 * hard edges lying on the glass.
 */
let seeThrough = false;
let reportedCursorX = -1;
/** The lite board paints no more often than this — 30 frames a second. */
const LITE_FRAME_MS = 1000 / 30;
/** Rounding room, so a 60 Hz screen's every other frame (33.3 ms) gets through. */
const LITE_FRAME_SLACK_MS = 4;
let lastLitePaintStamp = Number.NEGATIVE_INFINITY;
/** How the frames are keeping up while the tab plays — see framePace.ts. */
const framePace = createFramePace();
/**
 * The readout behind ?tabperf=1 (PERF message; TabPerfOverlay shows it): how
 * many frames the screen offered, how many were painted and what painting
 * cost this thread. Low frames with a cheap paint means the time goes where
 * this thread can't see it — the GPU.
 */
let perfOn = false;
const perf = {
  since: 0, frames: 0, painted: 0, paintMs: 0, paintMax: 0,
  // Frame intervals while the tab runs: the longest, those long enough to see
  // (> PERF_HITCH_MS), and those framePace throws away as "not a frame" (> PERF_GAP_MS).
  lastStamp: 0, wasRunning: false, frameGapMax: 0, hitches: 0, gaps: 0,
  // The audio clock stepping back (a stalled audio thread), and the longest wait for a TICK.
  slips: 0, slipMs: 0, slipMax: 0, lastTickAt: 0, tickGapMax: 0,
  // Paints made while a page turns — the whole board, every frame.
  turnFrames: 0, turnPaintMax: 0,
};
const PERF_HITCH_MS = 45;
const PERF_GAP_MS = 250;
/** The audio clock falling back by less than this is a late reading, not a slip. */
const PERF_SLIP_SEC = 0.002;

const withAlphaCache = new Map<string, Map<number, string>>();

/** "#rrggbb" → "rgba(r,g,b,a)". Used where a hit colour needs a live alpha. */
function withAlpha(hex: string, a: number): string {
  const kept = withAlphaCache.get(hex)?.get(a);
  if (kept !== undefined) return kept;
  if (hex.length !== 7 || hex[0] !== "#") return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const out = `rgba(${r},${g},${b},${a})`;
  colorEntries(withAlphaCache, hex).set(a, out);
  return out;
}

// What the neck is made of, on a dark board and on a light one. The strings take
// no colour of their own: the colours are the notes', and six coloured lines
// behind them competed with every one.
const NECK_METAL = {
  dark: {
    steel: "#8f969f",
    bronze: "#8d6a3e",
    shine: "rgba(240,205,150,0.6)",
    fret: ["#5d616a", "#f3f5f8", "#aeb3bd", "#33363d"],
    nut: ["#a99c7f", "#f1e8d2", "#c9bc9c"],
  },
  light: {
    steel: "#8b929c",
    bronze: "#a07a45",
    shine: "rgba(255,240,210,0.75)",
    fret: ["#8d8574", "#fffdf6", "#cfc7b6", "#7f7767"],
    nut: ["#b9a981", "#efe4c9", "#cdbf9c"],
  },
};
/** How much wider than its staff line (staffLineWidth) a plain and a wound string is drawn: a hairline carries no colour. */
const STRING_EXTRA = 0.2;
const STRING_EXTRA_WOUND = 0.7;
/** The light along the top of a wound string, as a share of its width: how thick, and how far off the middle. */
const STRING_SHINE_W = 0.3;
const STRING_SHINE_UP = 0.2;
/** A bar line is a fret: this wide, rounded by its shading. */
const FRET_W = 4.4;
/** The neck: a faint surface under the strings, setting them apart from the rhythm lane. */
const NECK_ALPHA = 0.04;
/** Every other bar's stretch of neck is this much stronger, so bars can be counted at a glance. */
const BAR_WASH_ALPHA = 0.035;
/** The winding on the wound strings: fine gaps in the board's colour along the line. */
const WINDING_ON = 1;
const WINDING_OFF = 1.5;
const WINDING_ALPHA = 0.3;
/** How far the neck reaches past the outer strings — clear of the pills, short of the row below. */
const neckPad = () => BLOCK_H / 2 + 5;
/** Top line to bottom line — the same height for any string count (see staffLineSpacing). */
const staffSpan = () => (stringCount - 1) * STRING_SPACING;


// ── Shared types (mirrored from TablatureViewer.tsx) ──────────────────────────
interface NoteRD {
  noteKey: string;
  /** 1–6 string number (1 = high e) — which line it lands on depends on flipStrings. */
  string: number;
  noteY: number;
  fret: number;
  color: string;
  isAccented?: boolean;
  isHammerOn?: boolean;
  isPullOff?: boolean;
  isBend?: boolean;
  bendSemitones?: number;
  isPreBend?: boolean;
  isRelease?: boolean;
  isVibrato?: boolean;
  isTap?: boolean;
  dynamics?: number;
  // Extended techniques
  isDead?: boolean;
  isGhost?: boolean;
  isPalmMute?: boolean;
  isLetRing?: boolean;
  isStaccato?: boolean;
  harmonicType?: number;
  slideIn?: number;
  slideOut?: number;
  /** Fretting-hand finger (1 = index … 4 = pinky). */
  finger?: number;
}

/** A note held on from the beat before — see tablatureRenderData. */
interface TieRD {
  string: number;
  noteY: number;
  fret: number;
  color: string;
  originKey?: string;
  opensBar: boolean;
}

interface BeatRD {
  offsetX: number;
  duration: number;
  topNoteY: number;
  chordName?: string;
  beamRight: boolean;
  beamRight2: boolean;
  prevBeamRight: boolean;
  prevBeamRight2: boolean;
  notes: NoteRD[];
  /** Absent in data built before ties existed. */
  ties?: TieRD[];
  isRest: boolean;
  tuplet?: number;
  /** Written note value in quarters (a triplet eighth is 0.5); falls back to `duration`. */
  writtenDuration?: number;
  dots?: number;
  pickStroke?: "down" | "up";
}

interface TimeSigMarker { x: number; sig: [number, number]; beatIdx: number; }
/** `beam`: one beam spans exactly the group, from its first beat to its last (see tablatureRenderData). */
interface TupletGroup { x1: number; x2: number; num: number; beam?: { x1: number; x2: number } }
interface TempoPoint { beatPos: number; ratio: number; }

// ── Worker state ──────────────────────────────────────────────────────────────
let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

// The winding on a wound string: one period of it, in device pixels, kept as a
// repeating pattern and rebuilt only when the board's colour or scale changes.
let windingTile: { key: string; pattern: CanvasPattern | null } | null = null;
function windingPattern(onPx: number, offPx: number): CanvasPattern | null {
  if (!ctx || typeof OffscreenCanvas === "undefined") return null;
  const key = `${bgColor}|${onPx}|${offPx}`;
  if (windingTile?.key === key) return windingTile.pattern;
  const tile = new OffscreenCanvas(onPx + offPx, 1);
  const g = tile.getContext("2d");
  if (g) {
    g.fillStyle = withAlpha(bgColor, WINDING_ALPHA);
    g.fillRect(0, 0, onPx, 1);
  }
  // A failure is kept too, so the dashed fallback doesn't retry every frame.
  windingTile = { key, pattern: g ? ctx.createPattern(tile, "repeat") ?? null : null };
  return windingTile.pattern;
}

/**
 * Every string of text on the board, drawn so it reads forwards on a mirrored
 * one too: flipping a label about its own anchor cancels the board's mirror
 * into a pure translation, which leaves alignment and baseline behaving exactly
 * as they do normally — the label simply lands on the mirrored spot.
 */
function drawText(text: string, x: number, y: number) {
  if (!ctx) return;
  if (!rightToLeft) { ctx.fillText(text, x, y); return; }
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(-1, 1);
  ctx.fillText(text, 0, y);
  ctx.restore();
}
let dpr = 1;
let rafId: ReturnType<typeof requestAnimationFrame> | null = null;

/** Posts the last second of the frame readout, once it is over. */
function reportPerf(now: number) {
  const span = now - perf.since;
  if (span < 1000) return;
  if (perf.since > 0) {
    self.postMessage({
      type: 'PERF_STATS',
      stats: {
        screenFps: (perf.frames * 1000) / span,
        paintFps: (perf.painted * 1000) / span,
        paintAvgMs: perf.painted > 0 ? perf.paintMs / perf.painted : 0,
        paintMaxMs: perf.paintMax,
        width: canvas?.width ?? 0,
        height: canvas?.height ?? 0,
        dpr,
        lite,
        running: perf.wasRunning,
        paged: pagedScroll,
        frameGapMaxMs: perf.frameGapMax,
        hitches: perf.hitches,
        gaps: perf.gaps,
        slips: perf.slips,
        slipMs: perf.slipMs,
        slipMaxMs: perf.slipMax,
        tickGapMaxMs: perf.tickGapMax,
        turnFrames: perf.turnFrames,
        turnPaintMaxMs: perf.turnPaintMax,
      },
    });
  }
  perf.since = now;
  perf.frames = 0;
  perf.painted = 0;
  perf.paintMs = 0;
  perf.paintMax = 0;
  perf.frameGapMax = 0;
  perf.hitches = 0;
  perf.gaps = 0;
  perf.slips = 0;
  perf.slipMs = 0;
  perf.slipMax = 0;
  perf.tickGapMax = 0;
  perf.turnFrames = 0;
  perf.turnPaintMax = 0;
}

// Render data
let renderBeats: BeatRD[] = [];
let measureEndXs: number[] = [];
let totalBeats = 1;
let hasAccentedNotes = false;
let hasDynamics = false;
let timeSigMarkers: TimeSigMarker[] = [];
let tupletGroups: TupletGroup[] = [];
let tempoMap: TempoPoint[] = [];
let cachedLoopSeconds = 0; // recomputed when bpm or tempoMap changes

// Viewport
let W = 0;
let H = 256;
// Uniform display scale derived from the viewer height (H / BASE_H). World
// coordinates stay height-independent; only the transform and the viewport
// extent (viewW/viewH) change with it.
let vscale = 1;

// Horizontal zoom multiplier applied to the base beat-width (1 = default).
// <1 compresses the score so more of it fits on screen; >1 enlarges it.
let zoom = 1;

// Where every beat sits (see tabSpacing.ts) and every bar line with it, rebuilt
// by relayout() whenever one of its inputs changes.
let xMap: BeatXMap = buildBeatXMap([], 1, baseBeatWidth(0), { pillHeight: BLOCK_H, fretFontScale });
let measureEndPx: number[] = [];
/** How each beat is counted ("1 e & a") — parallel to renderBeats, recomputed with the data. */
let beatCounts: (BeatCount | null)[] = [];
/** The counted beats inside the bars: in quarter notes, and where they land on the board. */
let beatTickBeats: number[] = [];
let beatTickPx: number[] = [];

// Playback
let isPlaying = false;
let startWallMs: number | null = null;
let bpm = 120;
let countInRemaining = 0;

// Audio-clock sync: AudioContext.currentTime readings from the main thread
// (TICK), smoothed between them — see workerAudioClock.ts.
let audioStartSec: number | null = null;
const audioClock = createAudioClock();
/** TICKs feed the clock. Without them (a board given no AudioContext) the fill
 *  steps' own stamps are all it has — those only time the fills, not the cursor. */
let clockFromTicks = false;

// Visual state — hit/miss overlay bookkeeping lives in noteHitVisualState.ts
// (see there for how HIT_NOTES/MISSED_NOTES/RESET/DATA update it) so it can be
// unit tested without a real Worker/OffscreenCanvas.
const visual = createNoteHitVisualState();
/** noteKey -> timing of its hit (NOTE_TIMINGS, see timingGrade.ts). Kept apart
 *  from the hit maps: it isn't frozen per pass, a re-hit note just overwrites
 *  its own entry. */
let noteTimings: Record<string, NoteTiming> = {};
type TimingLabelKind = "early" | "late" | "perfect";

// ── Live pitch: bend gauge & note tuner ────────────────────────────────────
/** The note under the matching cursor (TICK.pitch — LivePitch in
 *  pitchScoring.ts): for a bend or release how far the move has gone, 0 → 1;
 *  for any note the cents from the pitch it is written to end on. A held
 *  note only arrives here when the exercise scores intonation. */
let livePitch: { noteKey: string; kind: "bend" | "release" | "note"; amount: number | null; cents: number | null } | null = null;
/** What the gauge of a bend currently draws. Eased toward the live reading so a
 *  ~30 fps feed glides instead of stepping, and held where the string got to
 *  once the note is over. `tile` pins it to the pass it was played in. */
const bendGauges = new Map<string, { tile: number; amount: number; locked: boolean; lockAt: number }>();
/** A bend inside this many cents of its pitch, and most of the way there, locks in. */
const BEND_LOCK_CENTS = 20;
const BEND_LOCK_PULSE_MS = 450;
/** Past this the string has gone sharp of the target. */
const BEND_OVERSHOOT = 1.08;
const BEND_SHARP_COLOR = "#f59e0b";

/** What the tuner over a held note currently shows, eased like the bend gauge. */
const noteTuners = new Map<string, { tile: number; cents: number; lockAt: number | null }>();
/** The tuner's arc spans ±TUNER_RANGE_CENTS over ±TUNER_SWEEP radians. */
const TUNER_RANGE_CENTS = 50;
const TUNER_SWEEP = Math.PI / 3;
/** Cents bands of the intonation grades (pitchScoring.ts IN_TUNE / CLOSE). */
const IN_TUNE_CENTS = 20;
const CLOSE_CENTS = 40;
/** Steadily inside this, the tuner locks with a pulse. */
const TUNER_LOCK_CENTS = 8;
const INTONATION_CLOSE_COLOR = "#f59e0b";
const INTONATION_OFF_COLOR = "#f97316";

/** Colour of an intonation grade: the hit green, then amber, then orange. */
function intonationColor(grade: number): string {
  return grade >= 3 ? hitFill : grade === 2 ? INTONATION_CLOSE_COLOR : INTONATION_OFF_COLOR;
}
function intonationColorForCents(cents: number): string {
  const off = Math.abs(cents);
  return off <= IN_TUNE_CENTS ? hitFill : off <= CLOSE_CENTS ? INTONATION_CLOSE_COLOR : INTONATION_OFF_COLOR;
}
/** noteKey -> the timing label it shows and when it went up. Emptied as labels expire. */
const timingLabels = new Map<string, { kind: TimingLabelKind; at: number }>();
let hideNotes = false;

// Per-string tuning legend drawn pinned to the left edge (string 1 = high e …
// string 6 = low E). Empty → no gutter, no content inset (editor/preview views).
// Which strings light up is decided per-frame from the cursor (see the gutter draw).
interface TuningStringInfo { string: number; label: string; color: string; }
let tuningStrings: TuningStringInfo[] = [];
// Beats of anticipation: a string lights up once a note it carries is within this
// many beats ahead of the cursor (or is still ringing under it).
const TUNING_LOOKAHEAD_BEATS = 2;

// Repetition that most recently FINISHED — the one a matching reset's frozen
// snapshot describes. Matching grades against a clock shifted back by the input
// latency (~80-150ms), so its loop reset always reaches us *after* the visual
// cursor has already crossed into the next repetition. Pinning the snapshot to
// the tile the cursor sits in (what this used to do) therefore painted the
// finished pass's greens over the pass being played right now — the board read
// one full loop behind, and kept repainting the same greens with nothing being
// played. Which side of the boundary the cursor is on tells us which pass ended.
let lastFinishedTile = 0;

// Hit animation timestamps — noteKey → wall-clock ms when note was first hit
const HIT_ANIM_MS = 320;
/** How far the ring of a hit goes out from its head (world px), alone and in a chord. */
const HIT_RING_REACH = 7;
const HIT_RING_REACH_CHORD = 4.5;

// Visual cache for progressive fills to prevent backward snapping during latency variance
const noteVisualFill = new Map<string, number>();
// Hits and holds as the matching loop streams them (FILL_STEPS) — where a note
// has one, its fill is drawn from it rather than eased toward React's copy.
const liveFills = createLiveFills();
// Where the last playing frame had the cursor, to place incoming fill steps on a tile.
let lastDispCursor = 0;
let lastSeamless = false;

/** The board tile a streamed fill step was played on: the repetition whose
 *  copy of its beat lies nearest the cursor — matching runs behind the cursor
 *  by the input latency, so right after a wrap that is still the tile before. */
function liveFillTile(beat: number): number {
  const totalW = xMap.totalX;
  if (!lastSeamless || totalW <= 0) return 0;
  return Math.max(0, Math.round((lastDispCursor - beatToX(xMap, beat)) / totalW));
}

/** How wide a note's fill is when held through `heldBeat`, within its block. */
function heldFillWidth(heldBeat: number, beatPx: number, beatOffset: number, pxPerBeat: number, blockX: number, blockW: number): number {
  return Math.max(0, Math.min(blockW, beatPx + (heldBeat - beatOffset) * pxPerBeat - blockX));
}

/** The longest stretch of a sliding note's tail that bends into the next note (px). */
const SLIDE_BEND_MAX = 46;
/** A tail with less room than this past its head stays straight. */
const SLIDE_BEND_MIN = 14;
/** Length of the run-up drawn before a note that is slid into from nowhere (px). */
const SLIDE_IN_RUN = 30;
/** How many beats ahead the note a slide arrives on is looked for. */
const SLIDE_LOOKAHEAD = 8;

/**
 * Where the tail of a note that slides into the next one leaves the string:
 * straight from `x0` to `xs`, then an S-bend to `xe` — just inside the head
 * it arrives on — ending `lift` px off the string (negative = up the board,
 * for a slide to a higher fret).
 */
interface SlideBend {
  x0: number;
  xs: number;
  xe: number;
  lift: number;
}

const smoothstep = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** How far off the string a bent tail's middle is at `x`. */
const slideBendOffset = (bend: SlideBend, x: number) =>
  bend.lift * smoothstep((x - bend.xs) / (bend.xe - bend.xs));

/**
 * The outline of a bent tail `t` thick around the string at `y`. Added to the
 * current path, like pillPath; `dx` shifts it for a caller drawing under a
 * translate. Its ends are square: one sits under the note's own head, the
 * other under the head it slides into.
 */
function slideTailPath(bend: SlideBend, y: number, t: number, dx = 0) {
  if (!ctx) return;
  const { x0, xs, xe, lift } = bend;
  const half = t / 2;
  const steps = Math.max(4, Math.ceil((xe - xs) / 3));
  ctx.moveTo(x0 - dx, y - half);
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    ctx.lineTo(xs + (xe - xs) * u - dx, y + lift * smoothstep(u) - half);
  }
  for (let k = steps; k >= 0; k--) {
    const u = k / steps;
    ctx.lineTo(xs + (xe - xs) * u - dx, y + lift * smoothstep(u) + half);
  }
  ctx.lineTo(x0 - dx, y + half);
  ctx.closePath();
}

/**
 * The bend for the tail of `note` (in beat `beatIndex`), or null when it has
 * nowhere to slide to or no room to show it. The tail lifts towards a higher
 * fret and drops towards a lower one, by as much as keeps its outer edge level
 * with the top (or bottom) of the head it runs into.
 */
function slideBendFor(beatIndex: number, note: NoteRD, tailX: number, headRight: number, tailH: number): SlideBend | null {
  const last = Math.min(renderBeats.length - 1, beatIndex + SLIDE_LOOKAHEAD);
  for (let j = beatIndex + 1; j <= last; j++) {
    const target = renderBeats[j].notes.find((n) => n.noteY === note.noteY);
    if (!target) continue;
    const xe = xMap.xs[j] + BLOCK_PAD + BLOCK_CORNER;
    if (xe - headRight < SLIDE_BEND_MIN) return null;
    const reach = (BLOCK_H - tailH) / 2;
    return {
      x0: tailX,
      xs: Math.max(headRight + 2, xe - SLIDE_BEND_MAX),
      xe,
      lift: target.fret >= note.fret ? -reach : reach,
    };
  }
  return null;
}

// ── Performance: module-level reuse ──────────────────────────────────────────
// Reused each frame instead of allocating a new Map on every rAF tick
const stringLastPos = new Map<number, { x: number; cx: number; y: number; fret: number; slideOut: number }>();
// Dirty flag — skip rAF paint when nothing changed (paused, no animations)
let needsRedraw = true;
// False while something opaque covers the board (the alignment screen). Playback
// is unaffected — this worker only ever draws — so the frames are simply skipped
// until it comes back, and the dirty flag above survives to force one repaint.
let isVisible = true;
// Cache for bend badge text widths — ctx.measureText is expensive, text never changes
const bendTextWidthCache = new Map<string, number>();

// Scrub/pause position (writable by SCROLL message when paused)
let pausedCursorPos = 0;
let pausedScrollX = 0;

// ── Learn mode: the beat the lesson is waiting for the player to play ────────
/** LEARN message. `since` restarts the settle-in whenever the target moves on. */
let learnTarget: { keys: Set<string>; beatStart: number; beatEnd: number; since: number } | null = null;
/** The system asked for less motion (the main thread can read that, a worker can't). */
let reducedMotion = false;
/** A glide in progress (SCROLL with `smooth`): the paused view easing to its next resting place. */
let glide: { fromCursor: number; fromScroll: number; toCursor: number; toScroll: number; start: number } | null = null;
const GLIDE_MS = 320;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

// ── Standing board ────────────────────────────────────────────────────────────
// A page turns in step with the music: two thirds of a beat, so a slow piece
// turns unhurried and a fast one is standing again before its next notes are
// due — 333 ms at 120 bpm, kept between the two ends below. Eased at both ends
// (see `easeInOutCubic`): a turn that set off at full speed read as a jolt.
const PAGE_TURN_BEATS = 2 / 3;
const PAGE_TURN_MIN_MS = 180;
const PAGE_TURN_MAX_MS = 480;
const PAGE_TURN_DEFAULT_MS = 330;

/** The tempo at `beat` of the pass, in bpm. */
function tempoAt(beat: number): number {
  let ratio = 1;
  for (const segment of tempoMap) {
    if (segment.beatPos > beat) break;
    ratio = segment.ratio;
  }
  return bpm * ratio;
}

/** How long a page turn starting at `beat` of the pass takes, at the tempo there. */
function pageTurnMs(beat: number): number {
  const tempo = tempoAt(beat);
  if (!(tempo > 0)) return PAGE_TURN_DEFAULT_MS;
  return Math.min(PAGE_TURN_MAX_MS, Math.max(PAGE_TURN_MIN_MS, (60_000 / tempo) * PAGE_TURN_BEATS));
}
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** How far the played part of a standing page is dimmed into the board. */
const PAGE_PLAYED_DIM = 0.5;
/** Heads under the cursor this frame (world px): the played-page dim leaves them
 *  out, so the note that is ringing does not go grey the moment the cursor
 *  passes its head. Filled by the beat loop, read by the overlay after it. */
/** What the player steers by while a note rings — its bend gauge and badge, its
 *  tuner. The cursor is past the head by then, so drawn with the note they went
 *  grey with the played part just as they were needed: they wait for after it. */
const liveMarks: { tileOff: number; draw: () => void }[] = [];
/** Boxes among them (bend badges) that the cursor runs behind, as it does behind a ringing head. */
const liveBoxes: { x: number; y: number; w: number; h: number }[] = [];
/** The tag of the chord being played, kept out of the dimming too: it is still
 *  the one to hold long after the strum it is written over. */
let currentChordTag: { x: number; y: number; w: number } | null = null;
const ringingHeads: { x: number; y: number; w: number; inBox: boolean }[] = [];
/** The rest of what is ringing: a held note's tail, a strummed chord's whole box
 *  (its heads, `inBox`, included). The green a held note fills with grows behind
 *  the cursor, so dimmed with the played part it never once shone. */
const ringingBodies: { x: number; y: number; w: number; h: number; r: number }[] = [];
/** Close round a tail: any wider, and the neck left bright about it showed as a box. */
const RINGING_TAIL_PAD = 3;
/** Room left around a ringing head — its glow reaches this far. */
const RINGING_HEAD_PAD = 6;
/** The page being turned to, and the turn under way towards it. */
let pageTarget: number | null = null;
let pageTurn: { from: number; start: number; ms: number } | null = null;
let pageShown = 0;
let pageCache: { ends: number[]; totalW: number; visibleW: number; readAhead: boolean; starts: number[] } | null = null;

/** Where the pages of the current layout start, worked out once per layout. */
function currentPageStarts(totalW: number, visibleW: number): number[] {
  if (!pageCache || pageCache.ends !== measureEndPx || pageCache.totalW !== totalW || pageCache.visibleW !== visibleW || pageCache.readAhead !== pageReadAhead) {
    pageCache = { ends: measureEndPx, totalW, visibleW, readAhead: pageReadAhead, starts: pageStarts(measureEndPx, totalW, visibleW, pageReadAhead) };
  }
  return pageCache.starts;
}

/** Targets closer than this (world px) are the same page. A turn restarted on
 *  every rounding step of its target never got anywhere: the board stood on
 *  the last page while the cursor played on. */
const PAGE_SAME_PX = 0.5;

/** The standing board's scroll this frame: the cursor's page, or part-way
 *  through the turn to it. */
function standingScroll(target: number, clockMs: number, beat: number): number {
  if (pageTarget === null || reducedMotion) {
    pageTurn = null;
  } else if (Math.abs(target - pageTarget) > PAGE_SAME_PX) {
    pageTurn = { from: pageShown, start: clockMs, ms: pageTurnMs(beat) };
  }
  pageTarget = target;
  if (pageTurn) {
    const t = Math.min(1, (clockMs - pageTurn.start) / pageTurn.ms);
    pageShown = pageTurn.from + (target - pageTurn.from) * easeInOutCubic(t);
    if (t >= 1) pageTurn = null;
  } else {
    pageShown = target;
  }
  return pageShown;
}
const LEARN_SETTLE_MS = 320;
const LEARN_PING_MS = 1100;
const LEARN_COLOR = "#22d3ee";
/** Motion is off when the tab's animations are, or the system asks for less. */
const learnIsCalm = () => !hitAnimations || reducedMotion;

// ── Frame reuse: its state, and how far left the layout's beats reach ─────────
// (What it is for: "Reusing the frame before", ahead of paintFrame.)
/** The canvas still holds the last frame, drawn for the board as it is now. */
let reuseValid = false;
/** That frame's right bound of what it drew (world x). */
let reuseViewRight = 0;
/** That frame's scroll, in device px. */
let reuseScrollPx = 0;
/** Its first column (device px) with nothing but notes not yet reached. */
let reuseAheadPx = 0;

/** A layout whose notes reach further left than this is drawn whole every frame. */
const REUSE_MAX_REACH = 600;
/** Reach to the left that needs no thought: a beat is first drawn while it is
 *  still this far (world px) beyond the board's right edge. */
const REUSE_FREE_REACH = 30;
/** How far left of its own start each beat draws (world px): a slur comes over
 *  from the note before it on the string, a slide's line from where that note
 *  ended. Everything else a beat draws stays within REUSE_FREE_REACH. */
let beatLeftReach = new Float32Array(0);
/** The longest of them. */
let layoutLeftReach = 0;

function measureLeftReach() {
  beatLeftReach = new Float32Array(renderBeats.length);
  layoutLeftReach = 0;
  const lastOnString = new Map<number, { x: number; slideOut: number }>();
  for (let i = 0; i < renderBeats.length; i++) {
    const x = xMap.xs[i];
    let reach = 0;
    for (const note of renderBeats[i].notes) {
      const before = lastOnString.get(note.noteY);
      if (before && (before.slideOut > 0 || note.isHammerOn || note.isPullOff)) reach = Math.max(reach, x - before.x + 12);
    }
    for (const note of renderBeats[i].notes) lastOnString.set(note.noteY, { x, slideOut: note.slideOut ?? 0 });
    beatLeftReach[i] = reach;
    if (reach > layoutLeftReach) layoutLeftReach = reach;
  }
}

/**
 * Rebuilds where the beats sit after one of the inputs moved them — the notes,
 * the board's width, the zoom, the pill size. The paused view is kept in pixels,
 * and the pixels of every beat just changed, so it is carried over by beat: the
 * same beat stays under the cursor and at the left edge.
 */
function relayout() {
  const prev = xMap;
  xMap = buildBeatXMap(renderBeats, totalBeats, baseBeatWidth(W) * zoom, { pillHeight: BLOCK_H, fretFontScale });
  measureEndPx = measureEndXs.map((beat) => beatToX(xMap, beat));
  beatTickPx = beatTickBeats.map((beat) => beatToX(xMap, beat));
  measureLeftReach();
  const carry = (x: number) => beatToX(xMap, xToBeat(prev, x));
  pausedCursorPos = carry(pausedCursorPos);
  pausedScrollX = carry(pausedScrollX);
  if (glide) {
    glide.fromCursor = carry(glide.fromCursor); glide.toCursor = carry(glide.toCursor);
    glide.fromScroll = carry(glide.fromScroll); glide.toScroll = carry(glide.toScroll);
  }
}

// Hover preview — world-X of the measure start being hovered (null = no hover)
let hoverStartX: number | null = null;

// What the tab editor currently has selected, mirrored here so the preview can
// mark the same spot. Beats are world positions, strings are 1–6 (1 = high e).
// null = nothing selected (or no editor driving this viewer at all).
let selection: { startBeat: number; endBeat: number; startString: number; endString: number } | null = null;

// Sub-loop range in beats (null = full song loop)
let loopStartBeat: number | null = null;
let loopEndBeat:   number | null = null;

// The exercise's time runs out here — beats after the start, counted across
// passes (null = the tab loops on). Nothing is drawn past it while playing.
let playUntilBeat: number | null = null;

// Rest-active state — track changes to avoid flooding main thread
let lastRestActive = false;

// Whether user is playing sound during a rest (set by main thread)
let showRestWarning = false;

// ── SMuFL music font (Bravura) ────────────────────────────────────────────────
// Reuse the Bravura webfont already served for AlphaTab (public/alphatab/font) so
// the rhythm symbols render as real engraved glyphs instead of hand-drawn shapes.
// It is loaded into the worker's OWN FontFaceSet; until that resolves — or if the
// runtime can't load fonts inside a worker — `bravuraReady` stays false and every
// symbol falls back to the drawn shapes below, so the tab never renders blank.
let bravuraReady = false;
const RHY_GLYPH_PX = 30; // Bravura rhythm-symbol size, tuned to the ruler height
const RHY_GLYPH_FONT = `${RHY_GLYPH_PX}px Bravura`;
/** From the centre of a rhythm notehead to its stem: the head's right edge (Bravura's head is 1.18 staff spaces wide). */
const stemFromHead = () => (bravuraReady ? 0.59 * (RHY_GLYPH_PX / 4) : RHY_HEAD_R) - RHY_STEM_W / 2;
// SMuFL codepoints (Bravura is SMuFL-compliant).
const GLYPH_NOTEHEAD = { whole: "", half: "", black: "" };
const GLYPH_FLAG_UP: Record<number, string> = { 1: "", 2: "", 3: "" }; // 8th / 16th / 32nd
/** timeSig0 — the ten engraved time-signature digits follow it in order. */
const GLYPH_TIME_SIG_0 = 0xe080;
const TIME_SIG_PX = 34;
const TIME_SIG_FONT = `${TIME_SIG_PX}px Bravura`;
const timeSigGlyphs = new Map<number, string>();
/** A time-signature number as Bravura's engraved numerals. */
function timeSigGlyph(n: number): string {
  let glyph = timeSigGlyphs.get(n);
  if (glyph === undefined) {
    glyph = Array.from(n.toString(), (d) => String.fromCharCode(GLYPH_TIME_SIG_0 + Number(d))).join("");
    timeSigGlyphs.set(n, glyph);
  }
  return glyph;
}
const GLYPH_REST = {
  whole: "", half: "", quarter: "",
  eighth: "", sixteenth: "", thirtysecond: "",
};

(function loadBravura() {
  try {
    // `bravuraUrl` is set only where this runs off riff.quest (the MCP tab preview).
    const g = self as unknown as { fonts?: { add: (f: FontFace) => void }; bravuraUrl?: string };
    if (!g.fonts || typeof FontFace === "undefined") return;
    const face = new FontFace("Bravura", `url(${g.bravuraUrl ?? "/alphatab/font/Bravura.woff2"})`);
    face.load().then(f => { g.fonts!.add(f); bravuraReady = true; needsRedraw = true; reuseValid = false; })
      .catch(() => { /* keep the hand-drawn fallback */ });
  } catch { /* FontFace / worker fonts unsupported — keep the fallback */ }
})();

/** Draw a SMuFL glyph from Bravura at (x, y). Colour is inherited from ctx.fillStyle. */
function drawGlyph(g: string, x: number, y: number, align: CanvasTextAlign = "center", baseline: CanvasTextBaseline = "middle") {
  if (!ctx) return;
  ctx.font = RHY_GLYPH_FONT;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  drawText(g, x, y);
}

const lightenCache = new Map<string, Map<number, string>>();

// Lighten a "#rrggbb" colour toward white by `amt` (0..1). Non-hex passes through.
function lightenHex(hex: string, amt: number): string {
  const kept = lightenCache.get(hex)?.get(amt);
  if (kept !== undefined) return kept;
  if (hex.length !== 7 || hex[0] !== "#") return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amt);
  const out = `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
  colorEntries(lightenCache, hex).set(amt, out);
  return out;
}

// Fonts the board sets per note, as fixed strings. The browser skips setting
// the font it already has (~0.1 µs), but switching between two costs ~10× that
// — so a string is built once per size, and the small label font goes on only
// for a note that actually carries one of its labels.
const fretFonts = new Map<number, string>();
function fretFont(px: number): string {
  let font = fretFonts.get(px);
  if (font === undefined) {
    font = `bold ${px}px Inter, sans-serif`;
    fretFonts.set(px, font);
  }
  return font;
}
const ACCENT_FONT = "bold 9px Inter, sans-serif";
// The tab every mark on a note is written on (drawMark).
const MARK_FONT = "bold 9.5px Inter, sans-serif";
const MARK_H = 13;
/** A single letter's or digit's tab. */
const MARK_W = 14;
const MARK_PAD_X = 4;
const MARK_CORNER = 4;
/** How far a tab on a head's top corner stands out past it, sideways and up. */
const MARK_OUT_X = 3;
const MARK_OUT_Y = 10;
/** Height of a beat tick on the neck's edge. */
const BEAT_TICK_H = 5;
/** How far short of the neck's edges a bar line stops. */
const BAR_LINE_INSET = 3;
/** The palm-mute row, measured from the bottom of the lowest pill — clear of the neck's edge. */
const PM_ROW_GAP = 15;
/** The counting row, below the palm-mute row. */
const COUNT_ROW_GAP = 14;
/** "1 e & a" under the staff. */
const COUNT_FONT = "bold 9px Inter, sans-serif";
/** The playback cursor while it runs. */
const CURSOR_COLOR = "#06b6d4";
/** Bar number at a bar line. */
const BAR_NUMBER_FONT = "600 10px Inter, sans-serif";
// How far above the neck a bar's number sits, on top of its bar line.
const BAR_NUMBER_LIFT = 6;
/** A bar number lit as a jump target or a loop's start. */
const LIT_BAR_NUMBER_FONT = "700 10px Inter, sans-serif";
/** Gap the playback cursor leaves above the counting row, so the count under it stays readable. */
const CURSOR_COUNT_CLEAR = 9;
/** How far the board outside a loop fades towards its own colour. */
const LOOP_OUTSIDE_FADE = 0.55;
/** A rest the player is sounding through. */
const REST_WARN_COLOR = "#fbbf24";
/** On a light board, how far a bend label's text moves from the string's colour towards the ink. */
const BEND_TEXT_INK_LIGHT = 0.45;
/** The same for a vibrato wave, which lies on a tail of its own colour. */
const VIBRATO_INK_LIGHT = 0.4;
/** How far it is shaded on a solid tail, where the tail's own colour would hide it. */
const VIBRATO_SHADE = 0.42;
/** Free space two heads need between them for the slur's letter to sit there. */
const HP_TUCK_ROOM = 12;
/** One period of the vibrato wave along a tail (world px). */
const VIBRATO_WAVELENGTH = 14;
/** Furthest a let-ring note's tail runs on past the note before it has died away (world px). */
const LET_RING_REACH = 80;
/** How far a note's sound runs on past it: let ring only, and not on the lite
 *  board, which keeps dashes (a gradient per tail is fill-rate a slow GPU feels). */
function letRingReach(note: NoteRD, beatW: number): number {
  return note.isLetRing && !lite ? Math.min(LET_RING_REACH, beatW * 1.5) : 0;
}
/** Tuplet number widths — the bracket arms stop short of the number. */
const tupletLabelWidths = new Map<number, number>();

// Opaque blend of two "#rrggbb" colours, `amt` (0..1) of the way from `from` to
// `to`. Anything that isn't hex falls back to `to` at that opacity.
function mixHex(from: string, to: string, amt: number): string {
  if (from.length !== 7 || from[0] !== "#" || to.length !== 7 || to[0] !== "#") return withAlpha(to, amt);
  const mix = (i: number) => {
    const a = parseInt(from.slice(i, i + 2), 16);
    const b = parseInt(to.slice(i, i + 2), 16);
    return Math.round(a + (b - a) * amt);
  };
  return `rgb(${mix(1)}, ${mix(3)}, ${mix(5)})`;
}

/** mixHex, but "#rrggbb" out — for a blend that is mixed again. Non-hex input comes back as `to`. */
function mixHexToHex(from: string, to: string, amt: number): string {
  if (from.length !== 7 || from[0] !== "#" || to.length !== 7 || to[0] !== "#") return to;
  const mix = (i: number) => {
    const a = parseInt(from.slice(i, i + 2), 16);
    const b = parseInt(to.slice(i, i + 2), 16);
    return Math.round(a + (b - a) * amt).toString(16).padStart(2, "0");
  };
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/** How far a missed note's pill, and its digit, sit from the board towards its ink. */
const MISS_FILL_MIX = 0.3;
const MISS_DIGIT_MIX = 0.82;
let missTones: { key: string; fill: string; digit: string } | null = null;
/** A missed note keeps its place as a quiet pill in the board's own ink — grey on
 *  the dark board, light grey on paper — instead of fading out to nearly nothing. */
function missTone(): { fill: string; digit: string } {
  const key = bgColor + inkColor;
  if (missTones?.key !== key) {
    missTones = { key, fill: mixHexToHex(bgColor, inkColor, MISS_FILL_MIX), digit: mixHexToHex(bgColor, inkColor, MISS_DIGIT_MIX) };
  }
  return missTones;
}

// ── Neck edge ───────────────────────────────────────────────────────────────
// The neck is drawn as a board seen slightly from above, like the Note Hunt
// fretboard: its face goes from lighter at the top to darker at the bottom, and
// under the last string its side shows as a dark band where the bar lines (the
// tab's frets) carry on at one shared lean instead of straight down.
/** Height of the neck's visible side under the bottom string (world px). */
const NECK_EDGE_H = 10;
/** How far a bar line leans across that side, left over its height (world px). */
const NECK_EDGE_LEAN = 4;
let neckGradientCache: { key: string; face: CanvasGradient; edge: CanvasGradient } | null = null;
/** A light board (Paper, White, Sepia): the ink is dark, so light and shade swap roles. */
function isLightBoard(): boolean {
  if (bgColor.length !== 7 || bgColor[0] !== "#") return false;
  const channel = (i: number) => parseInt(bgColor.slice(i, i + 2), 16);
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5) > 140;
}
/** Seek and loop marks: the cursor's cyan, a shade deeper on a light board, where the bright one washes out. */
const markColor = () => (isLightBoard() ? "#0891b2" : "#22d3ee");
/** Learn mode's ring, wash and line: its bright cyan on a dark board, the mark's deeper one on a light board. */
const learnColor = () => (isLightBoard() ? markColor() : LEARN_COLOR);
/** The rest warning: bright amber on a dark board, a deeper amber on a light one, where the bright one washes out. */
const restWarnColor = () => (isLightBoard() ? "#d97706" : REST_WARN_COLOR);
/** The board's counting row ("1 e & a"), centre line. */
const countRowY = () => STAFF_TOP + staffSpan() + BLOCK_H / 2 + PM_ROW_GAP + COUNT_ROW_GAP;

/**
 * A bar's number lit in the mark colour over its plain one — where a jump would
 * land or where a loop comes round. Kept clear of the board's left edge. Returns
 * the right edge of the number, for whatever follows it.
 */
function drawLitBarNumber(label: string, barX: number, y: number, playMark: boolean): number {
  if (!ctx) return barX;
  const TRI_W = 5, TRI_GAP = 3;
  ctx.font = LIT_BAR_NUMBER_FONT;
  const tw = ctx.measureText(label).width;
  const x = Math.max(barX, tw / 2 + 2 + (playMark ? TRI_GAP + TRI_W : 0));
  // The plain number is already there: cover it rather than draw over it.
  if (seeThrough) {
    ctx.clearRect(x - tw / 2 - 2, y - 7, tw + 4, 14);
  } else {
    ctx.fillStyle = bgColor;
    ctx.fillRect(x - tw / 2 - 2, y - 7, tw + 4, 14);
  }
  ctx.fillStyle = markColor();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  drawText(label, x, y);
  if (playMark) {
    const tipX = x - tw / 2 - TRI_GAP;
    ctx.beginPath();
    ctx.moveTo(tipX - TRI_W, y - 4); ctx.lineTo(tipX, y); ctx.lineTo(tipX - TRI_W, y + 4);
    ctx.closePath();
    ctx.fill();
  }
  return x + tw / 2;
}

/**
 * A bend badge on a bar's opening beat (or the loop's start) stands right under
 * the bar's number and its loop mark: it comes down, nearer its note, until the
 * number has room. Returns the badge's centre line.
 */
function clearOfBarNumber(noteKey: string, beatStart: number, badgeY: number): number {
  const numBottom = STAFF_TOP - neckPad() - BAR_NUMBER_LIFT + 5;
  const top = badgeY - 9;
  if (top >= numBottom + 4) return badgeY;
  const a = noteKey.indexOf("-");
  const opensBar = noteKey.slice(a + 1, noteKey.indexOf("-", a + 1)) === "0" && noteKey.slice(0, a) !== "0";
  const loopHere = loopStartBeat !== null && loopEndBeat !== null && loopEndBeat > loopStartBeat && Math.abs(loopStartBeat - beatStart) < 1e-6;
  if (!opensBar && !loopHere) return badgeY;
  return badgeY + (numBottom + 4 - top);
}

/** Bar lines across the neck's side — a touch stronger on paper, where the side is mid-tone. */
const neckEdgeLineAlpha = () => (isLightBoard() ? 0.3 : 0.22);
const neckMetal = () => (isLightBoard() ? NECK_METAL.light : NECK_METAL.dark);
let neckMetalCache: { key: string; fret: CanvasGradient; nut: CanvasGradient } | null = null;
/** The fret's shading, across a bar line standing at x = 0, and the nut's, where it stands on the gutter. */
function neckMetalGradients(c: OffscreenCanvasRenderingContext2D) {
  const key = bgColor + inkColor;
  if (neckMetalCache?.key === key) return neckMetalCache;
  const metal = neckMetal();
  const fret = c.createLinearGradient(-FRET_W / 2, 0, FRET_W / 2, 0);
  [0, 0.32, 0.62, 1].forEach((at, i) => fret.addColorStop(at, metal.fret[i]));
  const nut = c.createLinearGradient(GUTTER_W - NUT_W + 1, 0, GUTTER_W + 1, 0);
  [0, 0.4, 1].forEach((at, i) => nut.addColorStop(at, metal.nut[i]));
  neckMetalCache = { key, fret, nut };
  return neckMetalCache;
}
function neckGradients(c: OffscreenCanvasRenderingContext2D, top: number, bottom: number) {
  const key = `${top}|${bottom}|${inkColor}|${bgColor}`;
  if (neckGradientCache?.key === key) return neckGradientCache;
  const light = isLightBoard();
  // Lit from above either way. On a dark board the ink is the light, so the
  // face carries more of it at the top; on paper the ink is the shade, so it
  // gathers towards the bottom edge instead.
  const face = c.createLinearGradient(0, top, 0, bottom);
  face.addColorStop(0, withAlpha(inkColor, NECK_ALPHA * (light ? 0.5 : 1.8)));
  face.addColorStop(1, withAlpha(inkColor, NECK_ALPHA * (light ? 1.9 : 0.4)));
  // The side: near-black under a dark board; on paper a soft tone of the ink
  // over the paper (warm brown on Sepia), never a black slab.
  const edge = c.createLinearGradient(0, bottom, 0, bottom + NECK_EDGE_H);
  edge.addColorStop(0, light ? mixHex(bgColor, inkColor, 0.13) : "rgba(0,0,0,0.45)");
  edge.addColorStop(1, light ? mixHex(bgColor, inkColor, 0.22) : "rgba(0,0,0,0.75)");
  neckGradientCache = { key, face, edge };
  return neckGradientCache;
}

// ── Played notes ────────────────────────────────────────────────────────────
// What the cursor has passed loses its colour: dimmed alone, the palette turned
// to brown and olive. Hits keep their green, misses have their own grey.
/** How much of a played note's colour goes: what is left still hints at its string. */
const PLAYED_GREY = 0.85;
/** The grey it goes to, from the board towards its ink. A page dims its played
 *  part evenly, so it starts from a lighter one; a scrolling board doesn't dim
 *  a note just passed at all. */
const PLAYED_INK = { page: 0.9, scroll: 0.47, pageLight: 0.4, scrollLight: 0.24 };
/** A hit on the note's last moment is only heard after it: wait, then drain, so
 *  it doesn't go grey on its way to green (seconds). */
const PLAYED_DRAIN_WAIT = 0.1;
const PLAYED_DRAIN = 0.3;
const PLAYED_DRAIN_STEPS = 6;

/** How far a note's colour has drained (0…1), `px` after the cursor left it at `pxPerSec`. */
function playedDrain(px: number, pxPerSec: number): number {
  if (!isPlaying || pxPerSec <= 0) return 1;
  const drained = (px / pxPerSec - PLAYED_DRAIN_WAIT) / PLAYED_DRAIN;
  return Math.round(Math.max(0, Math.min(1, drained)) * PLAYED_DRAIN_STEPS) / PLAYED_DRAIN_STEPS;
}

const playedColors = new Map<string, string>();
/** A played note's colour, `drained` (0…1) of the way to the board's grey. */
function playedColor(hex: string, drained: number): string {
  if (drained <= 0) return hex;
  const key = `${hex}|${drained}|${bgColor}|${inkColor}|${pagedScroll}`;
  let color = playedColors.get(key);
  if (color === undefined) {
    const light = isLightBoard();
    const ink = pagedScroll ? (light ? PLAYED_INK.pageLight : PLAYED_INK.page) : (light ? PLAYED_INK.scrollLight : PLAYED_INK.scroll);
    color = mixHexToHex(hex, mixHexToHex(bgColor, inkColor, ink), PLAYED_GREY * drained);
    if (playedColors.size >= COLOR_CACHE_MAX) playedColors.clear();
    playedColors.set(key, color);
  }
  return color;
}

/** The light along the top of a note's face, as on the app's progress bars: how tall, how far in, and how strong. */
const GLOSS_H = 2;
const GLOSS_TOP = 2.5;
const GLOSS_INSET = 5;
const GLOSS_ALPHA = 0.28;
const GLOSS_ALPHA_LIGHT = 0.38;
const GLOSS_ALPHA_PLAYED = 0.14;
/** The same on the board's own keys, which carry no colour: the string tiles, a chord's box. */
const KEY_GLOSS = 0.1;
const KEY_GLOSS_LIGHT = 0.6;
/** How far a note's lower edge stands out under its face (world px): how far it goes down when pressed. */
const KEY_LIP = 3;
/** How long the cursor takes to press a key down (seconds). */
const KEY_PRESS = 0.05;

/** How far down a key is (0…1), `px` after the cursor came to it at `pxPerSec`. */
function keyPress(px: number, pxPerSec: number): number {
  return lite || pxPerSec <= 0 ? 1 : Math.min(1, px / pxPerSec / KEY_PRESS);
}

/** Where a key's face stands against its place on the string, that far down: half its travel above it, then half below. */
const keyShift = (down: number) => KEY_LIP * (down - 0.5);

/** A held note's tail is drawn as the app's progress bars are: one colour, with a light along it. */
const TAIL_ALPHA = 0.85;
const TAIL_GLOSS_H = 1.6;
/** How far the tail's light keeps from the head, and from the tail's round end. */
const TAIL_GLOSS_INSET = 3.5;

const keyLips = new Map<string, string>();
/** The lower edge of a note still to be played, like the edge under the app's keys: its own colour, in shade. */
function keyLip(hex: string): string {
  const key = hex + isLightBoard();
  let lip = keyLips.get(key);
  if (lip === undefined) {
    lip = mixHex(hex, isLightBoard() ? "#3f3f46" : "#000000", 0.45);
    if (keyLips.size >= COLOR_CACHE_MAX) keyLips.clear();
    keyLips.set(key, lip);
  }
  return lip;
}

const pillEdges = new Map<string, string>();
/** The hairline round a filled pill: its own colour, a good step darker. */
function pillEdge(hex: string): string {
  let edge = pillEdges.get(hex);
  if (edge === undefined) {
    edge = mixHex(hex, "#000000", 0.38);
    if (pillEdges.size >= COLOR_CACHE_MAX) pillEdges.clear();
    pillEdges.set(hex, edge);
  }
  return edge;
}

type BoardTintRole = "tile" | "tileLip" | "tileInk" | "box" | "boxLit" | "boxLip";
/** How far from the board towards its ink, on a dark board and on a light one. */
const BOARD_MIX: Record<Exclude<BoardTintRole, "tileInk">, [number, number]> = {
  tile: [0.19, 0.1],
  tileLip: [0.09, 0.26],
  box: [0.17, 0.1],
  boxLit: [0.24, 0.14],
  boxLip: [0.075, 0.27],
};
const boardTints = new Map<string, string>();
let boardTintsFor = "";
/**
 * The board's own keys, kept per board: a string's gutter tile while it isn't
 * about to be played, with its lower edge and its letter in the string's
 * colour; a chord's box, and its lower edge.
 */
function boardTint(role: BoardTintRole, stringColor = ""): string {
  const board = bgColor + inkColor;
  if (board !== boardTintsFor) {
    boardTints.clear();
    boardTintsFor = board;
  }
  const key = role + stringColor;
  let color = boardTints.get(key);
  if (color === undefined) {
    const light = isLightBoard();
    // A plain tile with the letter in the string's colour: the colour mixed
    // into the board made brown and olive tiles of it.
    if (role === "tileInk") color = light ? mixHex(stringColor, inkColor, 0.35) : stringColor;
    else color = mixHex(bgColor, inkColor, BOARD_MIX[role][light ? 1 : 0]);
    if (boardTints.size >= COLOR_CACHE_MAX) boardTints.clear();
    boardTints.set(key, color);
  }
  return color;
}

// ── Pick stroke marker ────────────────────────────────────────────────────────
/** The printed picking symbols: ⊓ for a downstroke, ⋁ for an upstroke, centred on `x`. */
function drawPickStroke(stroke: "down" | "up", x: number) {
  if (!ctx) return;
  const half = PICK_W / 2;
  ctx.strokeStyle = PICK_COLOR;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (stroke === "down") {
    // Open-bottomed bracket — the ⊓ every score uses for a downstroke.
    ctx.moveTo(x - half, PICK_Y + PICK_H / 2);
    ctx.lineTo(x - half, PICK_Y - PICK_H / 2);
    ctx.lineTo(x + half, PICK_Y - PICK_H / 2);
    ctx.lineTo(x + half, PICK_Y + PICK_H / 2);
  } else {
    ctx.moveTo(x - half, PICK_Y - PICK_H / 2);
    ctx.lineTo(x, PICK_Y + PICK_H / 2);
    ctx.lineTo(x + half, PICK_Y - PICK_H / 2);
  }
  ctx.stroke();
}

// ── Palm mute ─────────────────────────────────────────────────────────────────
/** Stretches of palm-muted beats — recomputed with the render data. */
let pmRuns: PalmMuteRun[] = [];
// Measured once — the label and its font never change.
let palmMuteLabelW = 0;

/**
 * One "P.M." for a whole run of palm-muted beats, in the row below the staff:
 * the label under the first muted note, a dashed line to the last, and a hook
 * up where the muting ends. `x0` is the first head's left edge, `x1` the last
 * head's right edge, `room` the run's full width — a run too narrow for the
 * label gets "PM", and one too short for a line gets the label alone.
 */
function drawPalmMuteSpan(x0: number, x1: number, room: number, live: boolean) {
  if (!ctx) return;
  const staffBottom = STAFF_TOP + staffSpan();
  // Held inside the board when wide string spacing leaves little room under the staff.
  const y = Math.min(BASE_H - 7, staffBottom + BLOCK_H / 2 + PM_ROW_GAP);
  ctx.font = "bold 11px Inter, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = withAlpha(inkColor, live ? 0.95 : 0.6);
  if (palmMuteLabelW === 0) palmMuteLabelW = ctx.measureText("P.M.").width;
  const fits = palmMuteLabelW + 6 <= room;
  drawText(fits ? "P.M." : "PM", x0, y);
  const lineX = x0 + palmMuteLabelW + 5;
  if (!fits || x1 - lineX < 8) return;
  ctx.strokeStyle = withAlpha(inkColor, live ? 0.7 : 0.4);
  ctx.lineWidth = 1.2;
  ctx.lineCap = "butt";
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(lineX, y); ctx.lineTo(x1, y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x1, y - 5); ctx.stroke();
}

// ── Bend badge ────────────────────────────────────────────────────────────────
function drawBendBadge(
  label: string, icon: string,
  bgColor: string, textColor: string,
  bx: number, by: number, noteY: number,
): { x: number; y: number; w: number; h: number } | null {
  if (!ctx) return null;
  // A notch smaller than the 22 px heads: the badge labels the note, it
  // shouldn't outweigh it.
  ctx.font = "bold 12px Inter, sans-serif";
  const fullText = `${icon} ${label}`;
  let tw = bendTextWidthCache.get(fullText);
  if (tw === undefined) { tw = ctx.measureText(fullText).width; bendTextWidthCache.set(fullText, tw); }
  const padX = 6, bw = tw + padX * 2, bh = 18, r = 5;
  // The box is wider than the head it labels: on the opening note it would
  // slide under the tuning gutter, so it stops at the board's left edge while
  // the connector stays on the note.
  const cx = Math.max(bx, bw / 2 + 2);

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.moveTo(cx - bw / 2 + r, by - bh / 2);
  ctx.lineTo(cx + bw / 2 - r, by - bh / 2);
  ctx.arcTo(cx + bw / 2, by - bh / 2, cx + bw / 2, by - bh / 2 + r, r);
  ctx.lineTo(cx + bw / 2, by + bh / 2 - r);
  ctx.arcTo(cx + bw / 2, by + bh / 2, cx + bw / 2 - r, by + bh / 2, r);
  ctx.lineTo(cx - bw / 2 + r, by + bh / 2);
  ctx.arcTo(cx - bw / 2, by + bh / 2, cx - bw / 2, by + bh / 2 - r, r);
  ctx.lineTo(cx - bw / 2, by - bh / 2 + r);
  ctx.arcTo(cx - bw / 2, by - bh / 2, cx - bw / 2 + r, by - bh / 2, r);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = textColor; ctx.lineWidth = 1.5; ctx.stroke();
  // White reads on the dark tint a dark board gives the box; on paper the box
  // is pastel, so the text darkens the string's own colour instead.
  ctx.fillStyle = isLightBoard() ? mixHexToHex(textColor, inkColor, BEND_TEXT_INK_LIGHT) : "#ffffff";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  drawText(fullText, cx, by + 0.5);

  const lsy = by + bh / 2;
  const ley = noteY - 1; // noteY = top edge of block passed by caller
  if (ley > lsy + 2) {
    ctx.strokeStyle = textColor; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(bx, lsy); ctx.lineTo(bx, ley); ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.beginPath();
    ctx.moveTo(bx, ley); ctx.lineTo(bx - 3, ley - 6); ctx.lineTo(bx + 3, ley - 6);
    ctx.closePath(); ctx.fill();
  }
  return { x: cx - bw / 2, y: by - bh / 2, w: bw, h: bh };
}

/**
 * The bend gauge: the curved arrow tab notation draws for a bend, run off the
 * note's head — level along the string, then up to the target pitch (a release
 * mirrors it, down from the target back to the string). The curve fills, and a
 * dot rides it, as far as the string has actually been bent, so the player
 * watches their bend climb toward the line it has to reach.
 *
 * `amount` is how far the move has gone (0 → 1, past 1 = sharp). `verdict`
 * is the intonation result once the note has been graded, drawn as a label at
 * the top; null while it plays or where pitch isn't scored.
 */
function drawBendGauge(
  kind: "bend" | "release",
  x0: number, baseY: number, w: number, h: number,
  amount: number, color: string,
  lockAge: number | null,
  verdict: { grade: number; cents: number | null } | null,
) {
  if (!ctx) return;
  const topY = baseY - h;
  const x1 = x0 + w;
  const startY = kind === "bend" ? baseY : topY;
  const endY = kind === "bend" ? topY : baseY;
  const cx = x0 + w * 0.8;
  const pointAt = (t: number): [number, number] => {
    const u = 1 - t;
    return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * startY + 2 * u * t * startY + t * t * endY];
  };
  const sharp = amount > BEND_OVERSHOOT;
  const t = Math.max(0, Math.min(1, amount));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // The pitch the bend has to reach, as a faint guide line.
  if (kind === "bend") {
    ctx.strokeStyle = withAlpha(inkColor, 0.22);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x0, topY); ctx.lineTo(x1 + 6, topY); ctx.stroke();
    ctx.setLineDash([]);
  }

  // The whole move, ghosted…
  ctx.strokeStyle = withAlpha(inkColor, 0.16);
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x0, startY); ctx.quadraticCurveTo(cx, startY, x1, endY); ctx.stroke();

  // …and the part of it the string has covered.
  const fillColor = sharp ? BEND_SHARP_COLOR : color;
  if (t > 0.01) {
    ctx.strokeStyle = fillColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, startY);
    const steps = Math.max(2, Math.ceil(t * 16));
    for (let i = 1; i <= steps; i++) {
      const [px, py] = pointAt((t * i) / steps);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Target: an open ring the dot has to fill.
  ctx.strokeStyle = withAlpha(inkColor, 0.45);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x1, endY, 5, 0, Math.PI * 2); ctx.stroke();

  // Lock-in: a ring that flies off the target the moment the bend lands.
  if (lockAge !== null && lockAge < 1) {
    const eased = 1 - (1 - lockAge) * (1 - lockAge);
    ctx.strokeStyle = withAlpha(hitGlow, 0.85 * (1 - lockAge));
    ctx.lineWidth = 2.5 * (1 - lockAge) + 0.5;
    ctx.beginPath(); ctx.arc(x1, endY, 5 + eased * 12, 0, Math.PI * 2); ctx.stroke();
  }

  // The string, right now.
  const [dx, dy] = pointAt(t);
  ctx.fillStyle = fillColor;
  ctx.beginPath(); ctx.arc(dx, dy, 4.5, 0, Math.PI * 2); ctx.fill();

  if (verdict) {
    const inTune = verdict.grade >= 3;
    const label = verdict.cents === null
      ? "—"
      : inTune ? "in tune" : `${verdict.cents > 0 ? "+" : "−"}${Math.abs(verdict.cents)}¢`;
    ctx.font = "600 11px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = inTune ? hitGlow : intonationColor(verdict.grade);
    drawText(label, x1 + 10, endY);
  }
  ctx.restore();
}

/** Radius of a held note's tuner. */
const TUNER_R = 15;
/**
 * A tuner over the top string reaches into the rhythm lane, onto its own note's
 * head and stem: they make way while it is up. The beams stay — a hole in one
 * would cut through the notes beside it.
 */
function clearRhythmFor(cx: number, headTop: number, isBeamed: boolean) {
  if (!ctx) return;
  const x = cx - TUNER_R - 9;
  const y = isBeamed ? STEM_TOP_Y + 2 * (BEAM_H + BEAM_GAP) : 0;
  const w = (TUNER_R + 9) * 2;
  const h = headTop - 7 - y;
  if (seeThrough) {
    ctx.clearRect(x, y, w, h);
  } else {
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);
  }
}

/**
 * The tuner over a held note, for exercises that score intonation: an arc
 * across the top of the note's head — flat on the left, sharp on the right,
 * the in-tune band lit in the hit green — and a dot riding it at the pitch
 * the string is sounding right now. The dot, and the note's fill, go green
 * inside the band, amber a little out, orange further. Settle into the middle
 * and the tuner locks with a pulse.
 */
function drawNoteTuner(cx: number, cy: number, cents: number, lockAge: number | null) {
  if (!ctx) return;
  const r = TUNER_R;
  const angleFor = (c: number) => -Math.PI / 2 + (Math.max(-TUNER_RANGE_CENTS, Math.min(TUNER_RANGE_CENTS, c)) / TUNER_RANGE_CENTS) * TUNER_SWEEP;
  const color = intonationColorForCents(cents);
  ctx.save();
  ctx.lineCap = "round";

  // Scale: the whole range, then the in-tune band on top of it.
  ctx.strokeStyle = withAlpha(inkColor, 0.18);
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, angleFor(-TUNER_RANGE_CENTS), angleFor(TUNER_RANGE_CENTS)); ctx.stroke();
  ctx.strokeStyle = withAlpha(hitFill, 0.55);
  ctx.beginPath(); ctx.arc(cx, cy, r, angleFor(-IN_TUNE_CENTS), angleFor(IN_TUNE_CENTS)); ctx.stroke();

  // Centre mark — the written pitch.
  ctx.strokeStyle = withAlpha(inkColor, 0.6);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx, cy - r - 4); ctx.lineTo(cx, cy - r + 3); ctx.stroke();

  const a = angleFor(cents);
  const dx = cx + Math.cos(a) * r;
  const dy = cy + Math.sin(a) * r;
  if (lockAge !== null && lockAge < 1) {
    const eased = 1 - (1 - lockAge) * (1 - lockAge);
    ctx.strokeStyle = withAlpha(hitGlow, 0.85 * (1 - lockAge));
    ctx.lineWidth = 2.5 * (1 - lockAge) + 0.5;
    ctx.beginPath(); ctx.arc(dx, dy, 4 + eased * 10, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(dx, dy, 4.5, 0, Math.PI * 2); ctx.fill();

  // Out of the band, say by how much — that's what tells you which way to go.
  if (Math.abs(cents) > IN_TUNE_CENTS) {
    ctx.font = "700 11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = color;
    drawText(`${cents > 0 ? "+" : "−"}${Math.round(Math.abs(cents))}`, cx, cy - r - 6);
  }
  ctx.restore();
}

/**
 * What a held note's intonation came out as, once it has played out — only
 * for notes that missed the band: the cents, and an arrow saying which way the
 * string was off (up = sharp). The note's fill carries the grade's colour.
 */
function drawIntonationVerdict(cx: number, y: number, grade: number, cents: number) {
  if (!ctx) return;
  const color = intonationColor(grade);
  const sharp = cents > 0;
  const label = `${sharp ? "+" : "−"}${Math.abs(cents)}¢`;
  ctx.save();
  ctx.font = "700 11px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = color;
  const w = ctx.measureText(label).width;
  drawText(label, cx - 4, y);
  // Little caret after the number: up for sharp, down for flat.
  const ax = cx - 4 + w / 2 + 6;
  const ay = y - 6;
  ctx.beginPath();
  if (sharp) { ctx.moveTo(ax - 3.5, ay + 2); ctx.lineTo(ax, ay - 2.5); ctx.lineTo(ax + 3.5, ay + 2); }
  else { ctx.moveTo(ax - 3.5, ay - 2); ctx.lineTo(ax, ay + 2.5); ctx.lineTo(ax + 3.5, ay - 2); }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.75;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

/**
 * Where an off-beat hit was played, kept under its note for the rest of the
 * pass: a short arrow pointing left for early (ahead of the beat, which on the
 * board is to the left) and right for late. The "Early"/"Late" word over the
 * note fades right away; the arrow is what's left to read back afterwards.
 */
function drawTimingArrow(cx: number, y: number, early: boolean, strong: boolean) {
  if (!ctx) return;
  const half = 7;
  const tipX = early ? cx - half : cx + half;
  const tailX = early ? cx + half : cx - half;
  const back = early ? 4 : -4;
  ctx.save();
  ctx.strokeStyle = withAlpha(inkColor, strong ? 0.9 : 0.6);
  ctx.lineWidth = 1.75;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(tailX, y); ctx.lineTo(tipX, y);
  ctx.moveTo(tipX + back, y - 3.5); ctx.lineTo(tipX, y); ctx.lineTo(tipX + back, y + 3.5);
  ctx.stroke();
  ctx.restore();
}

// ── Rounded rectangle (pill) helper ──────────────────────────────────────────
/** Adds a pill sub-path to the current path without starting a new one, so
 *  several pills (a note's head + tail) can be filled or clipped as one shape. */
function pillPath(x: number, y: number, w: number, h: number, r: number, target: OffscreenCanvasRenderingContext2D | null = ctx) {
  if (!target) return;
  roundedPath(target, x, y, w, h, r);
}

/** `v` moved to a whole device pixel: an edge between two is blurred, each note's differently. */
const toPixel = (v: number) => snapToPixel(v, dpr * vscale);

function drawPill(x: number, y: number, w: number, h: number, r: number) {
  if (!ctx) return;
  ctx.beginPath();
  pillPath(x, y, w, h, r);
}

/** The light along the top of a key's face, whose corner is at (x, y). */
function drawKeyGloss(x: number, y: number, w: number, alpha: number) {
  if (!ctx) return;
  const inset = toPixel(GLOSS_INSET);
  drawShape(ctx, dpr * vscale, x + inset, y + toPixel(GLOSS_TOP), w - inset * 2, GLOSS_H, GLOSS_H / 2, `rgba(255,255,255,${alpha})`);
}

/** The light along a tail whose top is at `y`, between `x0`, the head's edge, and `x1`, its own end. */
function drawTailGloss(x0: number, x1: number, y: number, isPlayed: boolean) {
  const w = x1 - x0 - TAIL_GLOSS_INSET * 2;
  if (!ctx || lite || w < 5) return;
  ctx.fillStyle = `rgba(255,255,255,${isPlayed ? GLOSS_ALPHA_PLAYED : GLOSS_ALPHA})`;
  drawPill(x0 + TAIL_GLOSS_INSET, toPixel(y + TAIL_GLOSS_H), w, toPixel(TAIL_GLOSS_H), TAIL_GLOSS_H / 2);
  ctx.fill();
}

// ── Marks ─────────────────────────────────────────────────────────────────────
// What a note carries beside its fret — the finger, a hammer-on, a tap, a slide,
// a harmonic — stands on one kind of tab: the board's ink, cut out of whatever
// is under it by a hairline of the board. (A disc, a bare letter and a tab, they
// looked like three different things.) A bend keeps its own box and arrow.
const markWidths = new Map<string, number>();

/** A mark's empty tab, centred on (x, y). */
function drawMarkTab(x: number, y: number, w: number) {
  if (!ctx) return;
  ctx.fillStyle = inkColor;
  ctx.strokeStyle = bgColor;
  ctx.lineWidth = 1.5;
  drawPill(x - w / 2, y - MARK_H / 2, w, MARK_H, MARK_CORNER);
  ctx.fill();
  ctx.stroke();
}

/** The width of a mark's tab. Leaves the mark's font set. */
function markWidth(text: string): number {
  if (!ctx) return MARK_W;
  ctx.font = MARK_FONT;
  let w = markWidths.get(text);
  if (w === undefined) {
    w = Math.max(MARK_W, Math.ceil(ctx.measureText(text).width) + MARK_PAD_X * 2);
    markWidths.set(text, w);
  }
  return w;
}

/** A mark: its text on a tab, centred on (x, y). */
function drawMark(text: string, x: number, y: number) {
  if (!ctx) return;
  drawMarkTab(x, y, markWidth(text));
  ctx.fillStyle = bgColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  drawText(text, x, y + 0.5);
}

// ── Sustain: the fill running along a held note's tail ────────────────────────
// While a note is held, the filled part of its tail is a beam of blue-white
// light. At its front rides a small charged spark — a bright point with short
// arcs jumping round it — shedding little stars behind it. A note held to its
// end only lets the beam fade: nothing bursts and nothing leaves the note.
//
// The light is its own blue-white whatever hit colour is chosen — it is the
// reward, and reads apart from the fill it rides on.
/** How long the beam of a note held to its end takes to fade. */
const SUSTAIN_DONE_MS = 420;
/** How quickly the star lights up and dies down, per frame. */
const SUSTAIN_SPARK_EASE = 0.22;
const STAR_WHITE = "#ffffff";
const STAR_BLUE = "#7dd3fc";
/** The beam, widest and faintest first: [width, colour, share of its strength]. */
const STAR_BEAM: readonly (readonly [number, string, number])[] = [
  [14, "rgba(56,189,248,0.5)", 0.6],
  [6, STAR_BLUE, 1],
  [2.2, STAR_WHITE, 1],
];
/** How far the beam sways off the string, in world px. */
const STAR_BEAM_SWAY = 1.2;
/** The same "random" number for the same particle every frame, so each keeps its path. */
const starRandom = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** Motion is off when the tab's animations are, or the system asks for less. */
const sustainIsCalm = () => !hitAnimations || reducedMotion;

/** A four-pointed star, `r` to its tips, turned by `spin`. Drawn at the current globalAlpha. */
function drawStar(x: number, y: number, r: number, spin: number, color: string) {
  if (!ctx) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = spin + (i * Math.PI) / 4;
    const reach = i % 2 === 0 ? r : r * 0.28;
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  ctx.closePath();
  ctx.fill();
}

/** The beam's line from x0 to x1, swaying a little, added to `path`. */
function starBeamLine(path: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void }, x0: number, x1: number, y: number, time: number) {
  for (let x = x0; x <= x1; x += 3) {
    const grow = Math.min(1, (x - x0) / 30);
    const sway = Math.sin(x / 11 - time / 55) + Math.sin(x / 4.5 + time / 31) * 0.3;
    if (x === x0) path.moveTo(x, y + sway * STAR_BEAM_SWAY * grow);
    else path.lineTo(x, y + sway * STAR_BEAM_SWAY * grow);
  }
}

/** The filled part of a tail as a beam of light from x0 to x1, swaying a little. */
function drawStarBeam(x0: number, x1: number, y: number, strength: number, time: number) {
  if (!ctx || x1 - x0 < 4 || strength <= 0.02) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  // The same line under all three widths: worked out once a frame, not three
  // times — every held string of a chord has a beam of its own.
  let line: Path2D | null = null;
  if (typeof Path2D !== "undefined") {
    line = new Path2D();
    starBeamLine(line, x0, x1, y, time);
  }
  for (const [width, color, share] of STAR_BEAM) {
    ctx.globalAlpha = strength * share;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (line) {
      ctx.stroke(line);
    } else {
      ctx.beginPath();
      starBeamLine(ctx, x0, x1, y, time);
      ctx.stroke();
    }
  }
  ctx.lineCap = "butt";
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

/** The spark's halo, painted once per size into a bitmap: a gradient made
 *  anew for every held note in every frame was the costliest part of it. */
const SPARK_HALO = "125,211,252";
const sparkHalos = new Map<number, OffscreenCanvas>();

/** The halo for a spark `r` world px in radius, at device resolution, or null
 *  where the worker can't make canvases of its own. */
function sparkHaloSprite(r: number): OffscreenCanvas | null {
  if (typeof OffscreenCanvas === "undefined") return null;
  const rPx = Math.max(1, Math.ceil(r * dpr * vscale));
  const cached = sparkHalos.get(rPx);
  if (cached) return cached;
  const sprite = new OffscreenCanvas(rPx * 2, rPx * 2);
  const g = sprite.getContext("2d");
  if (!g) return null;
  const halo = g.createRadialGradient(rPx, rPx, 0, rPx, rPx, rPx);
  halo.addColorStop(0, `rgba(${SPARK_HALO},0.8)`);
  halo.addColorStop(1, `rgba(${SPARK_HALO},0)`);
  g.fillStyle = halo;
  g.beginPath();
  g.arc(rPx, rPx, rPx, 0, Math.PI * 2);
  g.fill();
  if (sparkHalos.size >= 8) sparkHalos.clear();
  sparkHalos.set(rPx, sprite);
  return sprite;
}

/** How often the arcs round the spark jump to new places. */
const SPARK_ARC_MS = 55;
const SPARK_ARCS = 4;

/** A short jagged arc from (x, y) out along `angle`, `length` long. */
function sparkArcPath(x: number, y: number, angle: number, length: number, seed: number) {
  if (!ctx) return;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  ctx.moveTo(x, y);
  for (let step = 1; step <= 3; step++) {
    const along = (length * step) / 3;
    const off = step === 3 ? 0 : (starRandom(step, seed) - 0.5) * 7;
    ctx.lineTo(x + dx * along - dy * off, y + dy * along + dx * off);
  }
}

/** The front of a growing fill, centred on (x, y): the beam back to `fromX`,
 *  a small charged spark with arcs jumping round it, and the small stars it
 *  sheds. `strength` 0–1. */
function drawSustainFront(x: number, y: number, tailH: number, fromX: number, strength: number, frameNow: number) {
  // The lite board keeps the fill's round front and nothing that glows on top of it.
  if (!ctx || lite || strength <= 0.02) return;
  const calm = sustainIsCalm();
  const time = calm ? 0 : frameNow;
  drawStarBeam(fromX, x, y, strength, time);
  const r = BLOCK_H * 0.55;
  const haloSprite = sparkHaloSprite(r);
  if (haloSprite) {
    ctx.globalAlpha = strength;
    ctx.drawImage(haloSprite, x - r, y - r, r * 2, r * 2);
  } else {
    const halo = ctx.createRadialGradient?.(x, y, 0, x, y, r);
    if (halo) {
      halo.addColorStop(0, `rgba(${SPARK_HALO},0.8)`);
      halo.addColorStop(1, `rgba(${SPARK_HALO},0)`);
      ctx.globalAlpha = strength;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (!calm) {
    // Arcs: the same few until the next jump, blue under a white core.
    const tick = Math.floor(time / SPARK_ARC_MS);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const [width, color] of [[2.4, STAR_BLUE], [1, STAR_WHITE]] as const) {
      ctx.globalAlpha = strength * 0.9;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < SPARK_ARCS; i++) {
        const seed = tick * 13 + i * 7;
        sparkArcPath(x, y, starRandom(i, seed) * Math.PI * 2, 8 + 8 * starRandom(i, seed + 1), seed + 2);
      }
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
  }
  ctx.globalAlpha = strength;
  ctx.fillStyle = STAR_WHITE;
  ctx.beginPath();
  ctx.arc(x, y, tailH * 0.45, 0, Math.PI * 2);
  ctx.fill();
  if (!calm) {
    for (let i = 0; i < 5; i++) {
      const life = (time / 600 + starRandom(i, 3)) % 1;
      const px = x - life * (40 + 60 * starRandom(i, 1));
      if (px <= fromX) continue;
      ctx.globalAlpha = strength * (1 - life);
      drawStar(px, y + (starRandom(i, 2) - 0.5) * 34 * life, 4.5 * (1 - life) + 1, time / 200 + i, i % 2 ? STAR_BLUE : STAR_WHITE);
    }
  }
  ctx.globalAlpha = 1;
}

/** A note held to its end, `age` (0–1) on: the beam along its tail, from
 *  `tailX` to `endX`, fades out and leaves the plain fill. */
function drawSustainDone(tailX: number, endX: number, y: number, age: number, frameNow: number) {
  if (!ctx || endX <= tailX) return;
  drawStarBeam(tailX, endX, y, 1 - age, frameNow);
}

// ── Chord box ─────────────────────────────────────────────────────────────────
/** Notes a beat needs to be drawn as a chord box rather than note by note. */
const CHORD_BOX_MIN_NOTES = 3;
/** How far the box reaches above its top note and below its bottom one. */
const CHORD_BOX_PAD = 3;
/** The hit colour along a held chord's strings: under full, so the heads stay ahead of it. */
const CHORD_RING_HIT_ALPHA = 0.75;

/**
 * The box a chord rings in: from its top string to its bottom one, from the
 * strum to where the chord ends — one quiet shape in the board's ink instead
 * of a coloured tail on every string, which stacked up into a wall of colour.
 * Lit while the cursor is in it; the stretch the chord was held for fills with
 * the hit colour, the way a single note's tail does.
 */
function drawChordBox(x: number, w: number, topY: number, bottomY: number, active: boolean, heldW: number, dim: number, down: number) {
  if (!ctx) return;
  const y = toPixel(topY - BLOCK_H / 2 - CHORD_BOX_PAD + keyShift(down));
  const h = toPixel(bottomY - topY + BLOCK_H + CHORD_BOX_PAD * 2);
  const r = BLOCK_CORNER + CHORD_BOX_PAD;
  ctx.globalAlpha = dim;
  if (down < 1) {
    ctx.fillStyle = boardTint("boxLip");
    drawPill(x, y + toPixel(KEY_LIP * (1 - down)), w, h, r);
    ctx.fill();
  }
  ctx.fillStyle = boardTint(active ? "boxLit" : "box");
  drawPill(x, y, w, h, r);
  ctx.fill();
  if (!lite) {
    ctx.fillStyle = `rgba(255,255,255,${isLightBoard() ? KEY_GLOSS_LIGHT : KEY_GLOSS})`;
    drawPill(x + r, y + toPixel(1.2), w - r * 2, Math.max(toPixel(1.4), 1 / (dpr * vscale)), 0.7);
    ctx.fill();
  }
  if (heldW > 0) {
    ctx.save();
    drawPill(x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = hitFill;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x, y, Math.min(w, heldW), h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ── Chord names ───────────────────────────────────────────────────────────────
// A chord's name stands large on the picking row, as in a songbook, just right of
// the beat's notehead and pick mark and clear of the pills, so the beat's rhythm
// and picking stay in view and the name reads as the header of the chord's
// column. Each name is painted once into a bitmap at device resolution and only
// blitted per frame, at whole device pixels, so the text stays exactly as sharp
// as text drawn straight on the board.
let CHORD_FONT = "700 20px Inter, sans-serif";
/** Tall enough for a "j" or a "g". */
const CHORD_TAG_H = 23;
/** The part of it over the neck's top edge: what stays out of the dimming, and clear of the cursor. */
const CHORD_TAG_CLEAR_H = 17;
const CHORD_TAG_PAD_X = 6;
const CHORD_TAG_RADIUS = 6;
/** Tag's left edge from the centre of the beat's head: past the notehead and pick mark. */
const CHORD_TAG_X = 10;
/** Room between the tag and the tops of the pills under it: none, so the name
 *  also stays below the rhythm lane's noteheads. */
const CHORD_TAG_GAP = 0;
const CHORD_TAG_CACHE_MAX = 64;
const chordTagWidths = new Map<string, number>();
const chordTagSprites = new Map<string, OffscreenCanvas>();

/** Paints a chord tag with its top-left corner at the origin of `g`. */
function paintChordTag(g: OffscreenCanvasRenderingContext2D, label: string) {
  g.font = CHORD_FONT;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = inkColor;
  g.fillText(label, CHORD_TAG_PAD_X, CHORD_TAG_H / 2);
}

/** A chord tag painted at device resolution, or null where the worker can't
 *  make canvases of its own. */
function chordTagSprite(label: string, w: number): OffscreenCanvas | null {
  if (typeof OffscreenCanvas === "undefined") return null;
  const s = dpr * vscale;
  const key = `${label}|${bgColor}|${inkColor}|${s}`;
  const cached = chordTagSprites.get(key);
  if (cached) return cached;

  const sprite = new OffscreenCanvas(Math.ceil(w * s), Math.ceil(CHORD_TAG_H * s));
  const g = sprite.getContext("2d");
  if (!g) return null;
  g.setTransform(s, 0, 0, s, 0, 0);
  paintChordTag(g, label);

  if (chordTagSprites.size >= CHORD_TAG_CACHE_MAX) chordTagSprites.clear();
  chordTagSprites.set(key, sprite);
  return sprite;
}

/** Draws the chord tag with its top-left corner at world (x, y) and returns its
 *  right edge. On a mirrored board the tag is flipped back as a whole, so its
 *  text reads forwards. */
function drawChordTag(label: string, x: number, y: number): number {
  if (!ctx) return x;
  let w = chordTagWidths.get(label);
  if (w === undefined) {
    ctx.font = CHORD_FONT;
    w = Math.ceil(ctx.measureText(label).width) + CHORD_TAG_PAD_X * 2;
    if (chordTagWidths.size >= CHORD_TAG_CACHE_MAX) chordTagWidths.clear();
    chordTagWidths.set(label, w);
  }

  const sprite = chordTagSprite(label, w);
  if (!sprite) {
    ctx.save();
    ctx.translate(rightToLeft ? x + w : x, y);
    if (rightToLeft) ctx.scale(-1, 1);
    paintChordTag(ctx, label);
    ctx.restore();
    return x + w;
  }
  // Snap to whole device pixels: a bitmap drawn between pixels is resampled,
  // which would soften the text as the board scrolls.
  const m = ctx.getTransform();
  const dx = Math.round(m.a * x + m.e);
  const dy = Math.round(m.d * y + m.f);
  ctx.save();
  ctx.setTransform(rightToLeft ? -1 : 1, 0, 0, 1, rightToLeft ? 2 * dx + sprite.width : 0, 0);
  ctx.drawImage(sprite, dx, dy);
  ctx.restore();
  return x + w;
}

/**
 * Marks a note the lesson is waiting for: a ring that closes in on it when it
 * becomes the target, and a ping that keeps going out from it for as long as it
 * is. With motion off it is the ring alone, standing still.
 */
function drawLearnHalo(x: number, y: number, w: number, h: number, now: number) {
  if (!ctx || !learnTarget) return;
  const calm = learnIsCalm();
  const age = now - learnTarget.since;
  const settle = calm ? 1 : easeOutCubic(Math.min(1, age / LEARN_SETTLE_MS));

  ctx.save();
  // As far off the head as the ring of a note being played.
  const pad = ACTIVE_RING_GAP + (1 - settle) * 14;
  ctx.globalAlpha = settle;
  ctx.strokeStyle = learnColor();
  ctx.lineWidth = 2;
  drawPill(x - pad, y - pad, w + pad * 2, h + pad * 2, BLOCK_CORNER + pad);
  ctx.stroke();

  if (!calm && age > LEARN_SETTLE_MS) {
    const p = ((age - LEARN_SETTLE_MS) % LEARN_PING_MS) / LEARN_PING_MS;
    const ping = 3 + 16 * easeOutCubic(p);
    ctx.globalAlpha = 0.5 * (1 - p);
    drawPill(x - ping, y - ping, w + ping * 2, h + ping * 2, BLOCK_CORNER + ping);
    ctx.stroke();
  }
  ctx.restore();
}

// Strings whose notes sit under the cursor or within the look-ahead window —
// i.e. the ones "about to be played". `curBeat` is the cursor position in beats
// (tile-0 space). renderBeats are sorted by offsetX, so we binary-search the
// first beat still ringing at the cursor and scan forward until past look-ahead.
function activeTuningStrings(curBeat: number): Set<number> {
  const active = new Set<number>();
  if (tuningStrings.length === 0 || renderBeats.length === 0) return active;
  let lo = 0, hi = renderBeats.length - 1, start = renderBeats.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (renderBeats[mid].offsetX + renderBeats[mid].duration >= curBeat) { start = mid; hi = mid - 1; }
    else lo = mid + 1;
  }
  for (let i = start; i < renderBeats.length; i++) {
    const b = renderBeats[i];
    if (b.offsetX > curBeat + TUNING_LOOKAHEAD_BEATS) break;
    for (const n of b.notes) active.add(n.string);
  }
  return active;
}

// ── Tuning gutter ─────────────────────────────────────────────────────────────
// A pinned column at the left edge naming each string's tuned note (reflecting
// the player's active tuning, e.g. Drop D → D A D G B E). A string lights up in
// its own colour only while it's about to be played (see activeTuningStrings);
// the rest stay dimmed. Drawn in screen space (after the scrolling content is
// restored) so it stays put while the tab scrolls underneath and notes vanish
// behind the opaque strip.
function drawTuningGutter(active: Set<number>) {
  if (!ctx || tuningStrings.length === 0) return;
  const viewH = H / vscale;

  // Opaque strip so scrolling notes disappear cleanly behind the labels …
  if (seeThrough) ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, GUTTER_W, viewH);
  // … feathered into the staff on its right edge (styleguide: separate with
  // background + space, never a hard border line).
  const edge = ctx.createLinearGradient(GUTTER_W - 10, 0, GUTTER_W, 0);
  edge.addColorStop(0, withAlpha(bgColor, 0.9));
  edge.addColorStop(1, withAlpha(bgColor, 0));
  ctx.fillStyle = edge;
  ctx.fillRect(GUTTER_W - 10, 0, 10, viewH);
  ctx.globalCompositeOperation = "source-over";

  // The nut: the bar the strings run from, in bone. An object on the board, not
  // a divider — it is what makes the staff read as a neck.
  ctx.fillStyle = lite ? neckMetal().nut[2] : neckMetalGradients(ctx).nut;
  drawPill(GUTTER_W - NUT_W + 1, STAFF_TOP - neckPad(), NUT_W, staffSpan() + neckPad() * 2, 1.5);
  ctx.fill();

  const scale = dpr * vscale;
  const pillX = toPixel(4), pillW = toPixel(26), pillH = toPixel(BLOCK_H), r = BLOCK_CORNER;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const st of tuningStrings) {
    const y = STAFF_TOP + stringRow(st.string, flipStrings, stringCount) * STRING_SPACING;
    const top = y - pillH / 2;
    // Notes are hidden (ear training) → light every string so we don't leak
    // which one is coming next; otherwise only the strings about to be played.
    const lit = hideNotes || active.has(st.string);

    // A string that isn't up next keeps its colour in the letter, so the tile,
    // the line and the pills on it still read as one string.
    // It is a key like the notes: up, until its string is the one to play.
    const shift = keyShift(lit ? 1 : 0);
    const keyY = toPixel(top + shift);
    ctx.globalAlpha = 1;
    if (!lit) drawShape(ctx, scale, pillX, keyY + toPixel(KEY_LIP), pillW, pillH, r, boardTint("tileLip"));
    drawShape(ctx, scale, pillX, keyY, pillW, pillH, r, lit ? st.color : boardTint("tile"));
    drawKeyGloss(pillX, keyY, pillW, lit ? GLOSS_ALPHA : isLightBoard() ? KEY_GLOSS_LIGHT : KEY_GLOSS);

    ctx.globalAlpha = lit ? 1 : 0.9;
    // Lit pills carry the string colour, so they follow the fret-number setting;
    // the others sit on a neutral grey and keep their own readable tone.
    const litInk = fretTextColor === "auto" ? readableInk(st.color) : fretTextColor;
    ctx.fillStyle = lit ? litInk : boardTint("tileInk", st.color);
    ctx.font = "bold 13px Inter, sans-serif";
    drawText(st.label, pillX + pillW / 2, y + shift + 0.5);
  }
  ctx.globalAlpha = 1;
}

// ── Tempo-aware cursor helpers ────────────────────────────────────────────────

/** Recompute total loop duration in wall-clock seconds using the tempo map + current bpm.
 *  Must be called whenever bpm or tempoMap changes. */
function recomputeLoopSeconds(): void {
  if (tempoMap.length === 0 || totalBeats <= 0) {
    cachedLoopSeconds = bpm > 0 ? totalBeats / (bpm / 60) : 0;
    return;
  }
  let total = 0;
  for (let i = 0; i < tempoMap.length; i++) {
    const segStart = tempoMap[i].beatPos;
    const segEnd = i + 1 < tempoMap.length ? tempoMap[i + 1].beatPos : totalBeats;
    const effectBpm = tempoMap[i].ratio * bpm;
    if (effectBpm > 0) total += (segEnd - segStart) / (effectBpm / 60);
  }
  cachedLoopSeconds = total;
}

/** Given elapsed wall-clock seconds, return cumulative beats elapsed (handles looping). */
function computeBeatsElapsed(elapsed: number): number {
  if (tempoMap.length === 0) return elapsed * (bpm / 60);
  if (cachedLoopSeconds <= 0) return 0;

  const loops = Math.floor(elapsed / cachedLoopSeconds);
  let t = elapsed - loops * cachedLoopSeconds; // time within current loop

  let beatPos = 0;
  for (let i = 0; i < tempoMap.length; i++) {
    const segStart = tempoMap[i].beatPos;
    const segEnd = i + 1 < tempoMap.length ? tempoMap[i + 1].beatPos : totalBeats;
    const effectBpm = tempoMap[i].ratio * bpm;
    if (effectBpm <= 0) continue;
    const segBeats = segEnd - segStart;
    const segSeconds = segBeats / (effectBpm / 60);
    if (t <= segSeconds + 1e-9) {
      beatPos = segStart + t * (effectBpm / 60);
      break;
    }
    t -= segSeconds;
    beatPos = segEnd;
  }
  return loops * totalBeats + beatPos;
}

// ── Rest symbol ───────────────────────────────────────────────────────────────
function drawRestSymbol(x: number, dur: number, color: string = RHYTHM_COLOR) {
  if (!ctx) return;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (bravuraReady) {
    // Real engraved rest glyph. Whole/half rests hang from / sit on a ledger
    // line; the shorter rests centre in the stem band.
    const g = dur >= 4 ? GLYPH_REST.whole : dur >= 2 ? GLYPH_REST.half : dur >= 1 ? GLYPH_REST.quarter
      : dur >= 0.5 ? GLYPH_REST.eighth : dur >= 0.25 ? GLYPH_REST.sixteenth : GLYPH_REST.thirtysecond;
    const ry = dur >= 4 ? RHY_HEAD_Y - RHY_GLYPH_PX * 0.3
      : dur >= 2 ? RHY_HEAD_Y - RHY_GLYPH_PX * 0.15
      : (STEM_TOP_Y + RHY_HEAD_Y) / 2 + 2;
    drawGlyph(g, x, ry, "center", "middle");
    return;
  }

  ctx.lineWidth = 1.5;

  if (dur >= 4.0) {
    // Whole rest: filled rectangle hanging below a ledger line
    const rw = 10, rh = 5;
    const ry = RHY_HEAD_Y - rh - 1;
    ctx.fillRect(x - rw / 2, ry, rw, rh);
    ctx.beginPath();
    ctx.moveTo(x - rw / 2 - 2, ry);
    ctx.lineTo(x + rw / 2 + 2, ry);
    ctx.stroke();
  } else if (dur >= 2.0) {
    // Half rest: filled rectangle sitting on a ledger line
    const rw = 10, rh = 5;
    const ry = RHY_HEAD_Y;
    ctx.fillRect(x - rw / 2, ry, rw, rh);
    ctx.beginPath();
    ctx.moveTo(x - rw / 2 - 2, ry + rh);
    ctx.lineTo(x + rw / 2 + 2, ry + rh);
    ctx.stroke();
  } else if (dur >= 1.0) {
    // Quarter rest: simplified zigzag
    const y0 = STEM_TOP_Y + 2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y0);
    ctx.lineTo(x - 2, y0 + 5);
    ctx.lineTo(x + 3, y0 + 10);
    ctx.lineTo(x - 1, y0 + 15);
    ctx.bezierCurveTo(x + 5, y0 + 18, x + 4, y0 + 22, x - 2, y0 + 26);
    ctx.stroke();
  } else {
    // Eighth/sixteenth rest: diagonal slash(es) with circle flag(s)
    const flagCount = dur < 0.25 ? 2 : 1;
    for (let f = 0; f < flagCount; f++) {
      const fy = RHY_HEAD_Y - 4 - f * 9;
      ctx.beginPath();
      ctx.moveTo(x - 4, fy + 8);
      ctx.lineTo(x + 4, fy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 4, fy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ── Reusing the frame before ─────────────────────────────────────────────────
// A note the cursor hasn't reached looks the same in every frame — only where
// it is on the screen changes, and it changes by a whole number of device
// pixels (the board scrolls on the pixel grid). So while the board plays, the
// part of the last frame that lies ahead of the cursor is moved, not drawn
// again: one copy instead of every string, pill, digit and rhythm glyph in
// three quarters of the board, 165 times a second. What is drawn afresh is
// everything up to and around the cursor — the notes being played and judged,
// their fills, pops and labels, the fade over what was played, the gutter —
// and the strip that scrolled in on the right.
//
// The two must tile the board exactly: a column drawn twice would blend its
// translucent parts twice. Hence the clip on whole device pixels.
/** How far outside a strip its beats are still looked for (world px): a chord
 *  name, a slur or a let-ring trail reaches past the beat that owns it. */
const REUSE_OVERHANG = 160;
/** Narrower than this (device px), what is left to reuse isn't worth a copy —
 *  and wide enough that the two strips never look at the same played beat. */
const REUSE_MIN_STATIC_PX = 400;
/** The board's right edge fades into the background over this much (world px),
 *  as the tuning gutter feathers the left one: notes leave instead of being cut. */
const RIGHT_FADE = 28;
/** How far right of the cursor something still in motion may reach (world
 *  px): a hit's glow, a timing label, a bend gauge beside a short note. */
const REUSE_CURSOR_REACH = 140;
/** …and past the end of the beat under the cursor: its lit pill and gauge. */
const REUSE_BEAT_REACH = 80;
/** Messages that only touch notes the cursor has reached — never what lies
 *  ahead of it. After any other message the next frame is drawn whole. */
const REUSE_SAFE_MESSAGES = new Set([
  "TICK", "FILL_STEPS", "FILL_RESET", "PERF",
  "HIT_NOTES", "HIT_NOTES_PATCH", "MISSED_NOTES", "MISSED_NOTES_PATCH", "NOTE_TIMINGS", "NOTE_TIMINGS_PATCH",
]);
/** The longest reach to the left among the beats that came into the drawn
 *  range (their head at or before the right bound) since the last frame. */
function enteredLeftReach(lastRight: number, right: number, seamless: boolean): number {
  const totalW = xMap.totalX;
  const head = BLOCK_PAD + BLOCK_H / 2;
  const tiled = seamless && totalW > 0;
  const firstTile = tiled ? Math.max(0, Math.floor(lastRight / totalW)) : 0;
  const lastTile = tiled ? Math.floor(right / totalW) : 0;
  let reach = 0;
  for (let tile = firstTile; tile <= lastTile; tile++) {
    const from = lastRight - tile * totalW - head;
    const to = right - tile * totalW - head;
    let lo = 0, hi = renderBeats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xMap.xs[mid] <= from) lo = mid + 1; else hi = mid;
    }
    for (let i = lo; i < renderBeats.length && xMap.xs[i] <= to; i++) {
      if (beatLeftReach[i] > reach) reach = beatLeftReach[i];
    }
  }
  return reach;
}

/** World x up to which this frame's look depends on the cursor: the beat (and
 *  palm-mute run) it is in, and the reach of what moves around it. */
function reachedRight(dispCursor: number, wrappedCursor: number): number {
  const tileOff = dispCursor - wrappedCursor;
  let right = dispCursor + REUSE_CURSOR_REACH;
  // The last beat that starts at or before the cursor.
  let lo = 0, hi = renderBeats.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xMap.xs[mid] <= wrappedCursor) lo = mid + 1; else hi = mid;
  }
  if (lo > 0) right = Math.max(right, tileOff + xMap.xs[lo] + REUSE_BEAT_REACH);
  for (const run of pmRuns) {
    const runL = xMap.xs[run.start];
    if (runL > wrappedCursor) break;
    const runR = xMap.xs[run.end + 1];
    if (wrappedCursor < runR) right = Math.max(right, tileOff + runR + REUSE_BEAT_REACH);
  }
  return right;
}

// ── Main render frame ─────────────────────────────────────────────────────────
/** The longest a frame's own timestamp may trail the clock and still be used. */
const FRAME_STAMP_MAX_LAG_MS = 100;

function paintFrame(frameStamp?: number) {
  if (!ctx || W === 0) return;

  // Covered: skip the paint but keep `needsRedraw` intact, so uncovering repaints
  // once with whatever arrived in the meantime rather than showing a stale board.
  if (!isVisible) return;

  // Labels expire here, not where they are drawn — a note scrolled out of view
  // would otherwise keep its label (and the paused repaint below) alive forever.
  const frameNow = Date.now();
  for (const [key, label] of timingLabels) {
    if (frameNow - label.at >= TIMING_LABEL_MS) timingLabels.delete(key);
  }
  // So do the hits' pop stamps, for the same reason.
  if (visual.hitTimestampsCount > 0) {
    for (const key of Object.keys(visual.hitTimestamps)) {
      if (frameNow - visual.hitTimestamps[key] >= HIT_ANIM_MS) {
        delete visual.hitTimestamps[key];
        visual.hitTimestampsCount--;
      }
    }
  }

  // Skip paint when paused and nothing animating
  const learnAnimating = learnTarget !== null && !learnIsCalm();
  if (!isPlaying && !needsRedraw && glide === null && !learnAnimating && visual.hitTimestampsCount === 0 && timingLabels.size === 0) {
    if (lastRestActive) {
      lastRestActive = false;
      self.postMessage({ type: 'REST_ACTIVE', isRest: false });
    }
    return;
  }
  needsRedraw = false;

  // A glide moves the paused view a step closer to where it is going.
  if (glide) {
    if (isPlaying) {
      glide = null;
    } else {
      const t = Math.min(1, (frameNow - glide.start) / GLIDE_MS);
      const eased = easeOutCubic(t);
      pausedCursorPos = glide.fromCursor + (glide.toCursor - glide.fromCursor) * eased;
      pausedScrollX = glide.fromScroll + (glide.toScroll - glide.fromScroll) * eased;
      if (t >= 1) glide = null;
    }
  }

  const totalW = xMap.totalX;
  // Viewport extent in world units — the context is scaled by dpr * vscale,
  // so a stretched (or shrunk) window shows the same world height (BASE_H).
  const viewW = W / vscale;
  const viewH = H / vscale;
  const neckBottom = STAFF_TOP + staffSpan() + neckPad();
  // Left inset for the pinned tuning gutter — all scrolling content shifts right
  // by this much so the first notes clear the string-name labels. 0 when no gutter.
  const contentLeft = tuningStrings.length > 0 ? GUTTER_W : 0;
  let dispCursor = pausedCursorPos;     // display cursor world-x (monotonic while seamless looping)
  let scrollX = pausedScrollX;
  let beatsElapsed = 0;
  let wrappedCursor = pausedCursorPos;  // cursor within a single repetition (tile-0 space)
  let seamless = false;                 // full-exercise seamless wrap active this frame
  let passStartX = 0;                   // world x the cursor's repetition starts at

  // The audio clock now, and the moment the streamed fills are drawn at: a
  // little behind it, so the steps around that moment are already in.
  // The board moves by the frame's own timestamp, which ticks with the screen,
  // not by the moment this code happens to run: that moment drifts a few ms
  // from frame to frame, the scroll steps came out uneven, and edges doubled
  // under an eye following the notes. A stamp that is missing or far behind
  // (a stalled frame) falls back to the clock.
  const clockMs = performance.now();
  const frameLagMs = frameStamp !== undefined && Number.isFinite(frameStamp) ? clockMs - frameStamp : 0;
  const stampLagMs = frameLagMs >= 0 && frameLagMs <= FRAME_STAMP_MAX_LAG_MS ? frameLagMs : 0;
  const audioNow = audioClockNow(audioClock, clockMs - stampLagMs);
  const fillRenderSec = audioNow !== null ? audioNow - liveFills.delaySec : null;

  if (isPlaying && countInRemaining === 0) {
    const elapsed = (audioStartSec !== null && audioNow !== null && clockFromTicks)
      ? (audioNow - audioStartSec)
      : startWallMs !== null ? (Date.now() - stampLagMs - startWallMs) / 1000 : 0;
    beatsElapsed = computeBeatsElapsed(elapsed);

    if (loopStartBeat !== null && loopEndBeat !== null && loopEndBeat > loopStartBeat
        && beatsElapsed >= loopStartBeat) {
      // Sub-loop: keep the existing jump-back behavior within the selected range
      const loopDur = loopEndBeat - loopStartBeat;
      const relBeat = beatsElapsed - loopStartBeat;
      const loopBeat = loopStartBeat + (relBeat % loopDur);
      dispCursor = beatToX(xMap, loopBeat);
      wrappedCursor = dispCursor;
    } else {
      // Full-exercise loop: monotonic cursor + tiled score so the ribbon scrolls
      // continuously into the next repetition with no snap-back.
      seamless = totalBeats > 0;
      const pass = totalBeats > 0 ? Math.floor(beatsElapsed / totalBeats) : 0;
      wrappedCursor = totalBeats > 0 ? beatToX(xMap, beatsElapsed - pass * totalBeats) : 0;
      passStartX = pass * totalW;
      dispCursor = passStartX + wrappedCursor;
    }
    lastDispCursor = dispCursor;
    lastSeamless = seamless;
    // Pause/seek anchor stays within a single repetition (tile-0 space)
    pausedCursorPos = wrappedCursor;
    if (pagedScroll) {
      const starts = currentPageStarts(totalW, viewW - contentLeft);
      // The pass's start as it was multiplied out, not dispCursor - wrappedCursor:
      // that difference comes back a rounding step off, a different one from
      // frame to frame, and each looked like a new page to turn to.
      scrollX = standingScroll(pagedScrollX(starts, passStartX, wrappedCursor), clockMs - stampLagMs, xToBeat(xMap, wrappedCursor));
      // Pausing leaves the page where it stands.
      pausedScrollX = pagedScrollX(starts, 0, wrappedCursor);
    } else {
      scrollX = Math.max(0, dispCursor - viewW / 4);
      pausedScrollX = Math.max(0, wrappedCursor - viewW / 4);
    }
  }
  if (!isPlaying || countInRemaining !== 0 || !pagedScroll) { pageTarget = null; pageTurn = null; }

  // The board scrolls in whole device pixels. At a fractional offset every edge
  // and every glyph is antialiased differently from one frame to the next, and
  // a tab that is sharp when it stands still smears as soon as it moves.
  const devicePx = dpr * vscale;
  scrollX = Math.round(scrollX * devicePx) / devicePx;
  const viewL = scrollX - 50;
  const viewR = scrollX + viewW + 50;
  const tileStart = seamless && totalW > 0 ? Math.max(0, Math.floor(viewL / totalW)) : 0;
  const tileEnd   = seamless && totalW > 0 ? Math.floor(viewR / totalW) : 0;
  // Repetition the cursor is currently in — the one just before it is the
  // outgoing tail that should keep the previous pass's frozen hit/miss state.
  const activeTile = seamless && totalW > 0 ? Math.floor(dispCursor / totalW) : 0;
  // A wrap-triggered freeze always lands near a repetition boundary. Still in
  // the first half of a tile ⇒ the cursor just crossed in and the pass that
  // ended is the one behind; past the halfway mark ⇒ matching wrapped first
  // (zero-latency native input) and the finishing pass is this very tile.
  lastFinishedTile = seamless && totalW > 0 && dispCursor % totalW < totalW / 2
    ? activeTile - 1
    : activeTile;

  // Everything the board shows, for the beats between cullL and cullR (world
  // x). Called once for the whole board, or once per strip when the rest of
  // the last frame is reused — the caller has then clipped to the strip.
  const drawBoard = (cullL: number, cullR: number, withGutter: boolean) => {
  if (!ctx) return;
  ringingHeads.length = 0;
  ringingBodies.length = 0;
  currentChordTag = null;
  liveMarks.length = 0;
  liveBoxes.length = 0;
  // ── Clear & translate ────────────────────────────────────────────────────
  // Set every frame, not only on INIT/RESIZE: a context restored after a GPU
  // reset (or a frame that threw between save and restore) is left on the
  // identity transform. The board then draws at 1/(dpr·vscale) of its size and
  // the clear stops short of the right edge, so every note scrolled past piles
  // up in the uncleared strip.
  ctx.setTransform(dpr * vscale, 0, 0, dpr * vscale, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);
  ctx.save();
  ctx.translate(contentLeft - scrollX, 0);

  // ── Where the exercise's time runs out ───────────────────────────────────
  // Bars the remaining time can't fit are not drawn at all: everything from the
  // end of the last one that fits is clipped away, staff lines included, so
  // the board ends there instead of offering music that will be cut short.
  let playUntilX: number | null = null;
  if (seamless && playUntilBeat !== null && totalBeats > 0) {
    const pass = Math.floor(playUntilBeat / totalBeats + 1e-9);
    playUntilX = pass * totalW + beatToX(xMap, playUntilBeat - pass * totalBeats);
    ctx.save();
    ctx.beginPath();
    ctx.rect(viewL, -viewH, Math.max(0, playUntilX - viewL), viewH * 3);
    ctx.clip();
  }

  // ── The neck and its strings — by gauge, steel and bronze (drawn once) ────
  if (!hideNotes) {
    const lineL = Math.max(0, scrollX);
    const lineR = seamless ? scrollX + viewW + 10 : Math.min(totalW, scrollX + viewW + 10);
    const neckT = STAFF_TOP - neckPad();
    const neckB = STAFF_TOP + staffSpan() + neckPad();
    if (lite) {
      ctx.fillStyle = withAlpha(inkColor, NECK_ALPHA);
      ctx.fillRect(lineL, neckT, lineR - lineL, neckB - neckT);
    } else {
      const { face, edge } = neckGradients(ctx, neckT, neckB);
      ctx.fillStyle = face;
      ctx.fillRect(lineL, neckT, lineR - lineL, neckB - neckT);
      ctx.fillStyle = edge;
      ctx.fillRect(lineL, neckB, lineR - lineL, NECK_EDGE_H);
    }
    ctx.lineCap = "butt";
    const metal = neckMetal();
    let boardMatrix: DOMMatrix | null = null;
    for (let row = 0; row < stringCount; row++) {
      const y = STAFF_TOP + row * STRING_SPACING;
      const line = staffLineWidth(row, flipStrings, stringCount);
      const isWound = line > 1;
      const width = line + (isWound ? STRING_EXTRA_WOUND : STRING_EXTRA);
      ctx.strokeStyle = isWound ? metal.bronze : metal.steel;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(lineL, y); ctx.lineTo(lineR, y);
      ctx.stroke();
      if (isWound && !lite) {
        const shineY = y - width * STRING_SHINE_UP;
        ctx.strokeStyle = metal.shine;
        ctx.lineWidth = width * STRING_SHINE_W;
        ctx.beginPath();
        ctx.moveTo(lineL, shineY); ctx.lineTo(lineR, shineY);
        ctx.stroke();
        // The winding. Its phase is tied to the board, not to the line's left
        // end, so it stays put on the string while the tab scrolls. Both the
        // pattern and its phase are whole device pixels: a 2.5px period at a
        // fractional scroll position aliased into ragged, uneven dashes.
        boardMatrix ??= ctx.getTransform();
        const m = boardMatrix;
        const scale = Math.abs(m.a) || 1;
        const onPx = Math.max(1, Math.round(WINDING_ON * scale));
        const offPx = Math.max(1, Math.round(WINDING_OFF * scale));
        const winding = windingPattern(onPx, offPx);
        if (winding) {
          // Filled in device pixels from a one-period tile: a dashed stroke
          // this fine is hundreds of dashes per string, every frame.
          const anchor = Math.round(m.e);
          ctx.setTransform(1, 0, 0, 1, anchor, 0);
          ctx.fillStyle = winding;
          ctx.fillRect(Math.min(m.a * lineL, m.a * lineR) + m.e - anchor, m.d * (y - width / 2) + m.f, scale * (lineR - lineL), m.d * width);
          ctx.setTransform(m);
        } else {
          const on = onPx / scale;
          const off = offPx / scale;
          const period = on + off;
          const origin = (Math.round(m.e) - m.e) / m.a;
          ctx.strokeStyle = withAlpha(bgColor, WINDING_ALPHA);
          ctx.lineWidth = width;
          ctx.setLineDash([on, off]);
          ctx.lineDashOffset = (((lineL - origin) % period) + period) % period;
          ctx.beginPath();
          ctx.moveTo(lineL, y); ctx.lineTo(lineR, y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
        }
      }
    }
  }

  // ── Learn mode — the beat to play, lit from top to bottom ────────────────
  // The column opens out from the cursor when the target moves on, and breathes
  // with the ping on the note, so the eye is led to what has to be played.
  // Under the notes: over them it tinted the very note it points at.
  const isLearning = learnTarget !== null && !isPlaying;
  if (learnTarget && isLearning) {
    const calm = learnIsCalm();
    const settle = calm ? 1 : easeOutCubic(Math.min(1, (frameNow - learnTarget.since) / LEARN_SETTLE_MS));
    const breathe = calm ? 0.5 : 0.5 + 0.5 * Math.sin(frameNow / 260);
    const colX = beatToX(xMap, learnTarget.beatStart);
    const colW = beatToX(xMap, learnTarget.beatStart + Math.min(1, learnTarget.beatEnd - learnTarget.beatStart)) - colX;
    const wash = ctx.createLinearGradient(0, 0, 0, viewH);
    wash.addColorStop(0, withAlpha(learnColor(), 0));
    wash.addColorStop(0.5, withAlpha(learnColor(), 0.06 + 0.05 * breathe));
    wash.addColorStop(1, withAlpha(learnColor(), 0));
    ctx.fillStyle = wash;
    ctx.fillRect(colX, 0, colW * settle, viewH);
  }

  // ── Per-tile score content — one tile per visible repetition ─────────────
  // In seamless full-loop mode the score is tiled so the viewport can straddle
  // a repetition boundary; tileStart..tileEnd is 0..0 in every other case.
  for (let tile = tileStart; tile <= tileEnd; tile++) {
    const tileOff = tile * totalW;
    // Local (tile-space) viewport + cursor — shadow the outer world-space values
    const visL = cullL - tileOff;
    const visR = cullR - tileOff;
    const cursorPos = dispCursor - tileOff;
    // Outgoing tail (the repetition just behind the cursor) renders the frozen
    // previous-pass state so it stays painted instead of resetting to raw.
    // `tile < activeTile` is a hard guarantee, not an optimisation: a frozen
    // snapshot describes a pass that is over, so it may never paint the
    // repetition the cursor is currently in — that alone is what made the
    // display show the previous loop's feedback instead of the live one.
    const isOutgoing = seamless && visual.hasFrozen && tile === visual.frozenTile && tile < activeTile;
    const tileHit = isOutgoing ? visual.frozenHitNotes : visual.hitNotes;
    const tileMissed = isOutgoing ? visual.frozenMissedNotes : visual.missedNotes;
    ctx.save();
    ctx.translate(tileOff, 0);

  // ── Bars — alternate wash, numbers, beat ticks ───────────────────────────
  // Every other bar's stretch of neck sits on a faint wash and each bar carries
  // its number over its opening bar line (the first one goes without, as in
  // print). Small and quiet, off the strings: a bold number beside the pills
  // read as one more fret. Parity runs on across repetitions so two unwashed
  // bars never meet at the loop seam.
  const neckTop = STAFF_TOP - neckPad();
  if (showMeasureLines && !hideNotes && measureEndPx.length > 0) {
    ctx.font = BAR_NUMBER_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let mi = 0; mi < measureEndPx.length; mi++) {
      const barL = mi === 0 ? 0 : measureEndPx[mi - 1];
      const barR = measureEndPx[mi];
      if (barR < visL) continue;
      if (barL > visR) break;
      if ((tile * measureEndPx.length + mi) % 2 === 1) {
        ctx.fillStyle = withAlpha(inkColor, BAR_WASH_ALPHA);
        ctx.fillRect(barL, neckTop, barR - barL, neckBottom - neckTop);
      }
      if (mi > 0) {
        ctx.fillStyle = withAlpha(inkColor, 0.38);
        drawText(String(mi + 1), barL, neckTop - BAR_NUMBER_LIFT);
      }
    }

    // The beats inside each bar, ticked on both edges of the neck.
    ctx.strokeStyle = withAlpha(inkColor, 0.3);
    ctx.lineWidth = 1;
    ctx.lineCap = "butt";
    ctx.beginPath();
    for (const x of beatTickPx) {
      if (x < visL) continue;
      if (x > visR) break;
      ctx.moveTo(x, neckTop); ctx.lineTo(x, neckTop + BEAT_TICK_H);
      ctx.moveTo(x, neckBottom); ctx.lineTo(x, neckBottom - BEAT_TICK_H);
    }
    ctx.stroke();
  }

  // ── Measure lines — the neck's frets ────────────────────────────────────
  // Metal, across the whole neck. With the notes hidden there is no neck: plain
  // lines, in a single batched path.
  if (showMeasureLines) {
    const isNeck = !hideNotes;
    const barTop = neckTop + BAR_LINE_INSET;
    const barBottom = neckBottom - BAR_LINE_INSET;
    ctx.strokeStyle = withAlpha(inkColor, 0.4);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.fillStyle = lite ? neckMetal().fret[2] : neckMetalGradients(ctx).fret;
    ctx.beginPath();
    const barLine = (x: number) => {
      if (!ctx) return;
      if (!isNeck) {
        ctx.moveTo(x, barTop); ctx.lineTo(x, barBottom);
        return;
      }
      // The shading is laid across x = 0.
      ctx.translate(x, 0);
      ctx.fillRect(-FRET_W / 2, neckTop, FRET_W, neckBottom - neckTop);
      ctx.translate(-x, 0);
    };
    // The nut is the first bar's line where there is one.
    if (!isNeck || tuningStrings.length === 0) barLine(0);
    // Binary search for first visible measure bar, then scan forward
    if (measureEndPx.length > 0) {
      let lo = 0, hi = measureEndPx.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (measureEndPx[mid] < visL) lo = mid + 1; else hi = mid;
      }
      for (let mi = lo; mi < measureEndPx.length; mi++) {
        const x = measureEndPx[mi];
        if (x > visR) break;
        barLine(x);
      }
    }
    ctx.stroke();

    if (!lite && isNeck) {
      // …and carry on across the neck's side at one shared lean (see NECK_EDGE_H).
      const edgeTop = neckBottom;
      const edgeBottom = neckBottom + NECK_EDGE_H;
      ctx.strokeStyle = withAlpha(inkColor, neckEdgeLineAlpha());
      ctx.lineWidth = 2;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(0, edgeTop); ctx.lineTo(-NECK_EDGE_LEAN, edgeBottom);
      for (const x of measureEndPx) {
        if (x < visL) continue;
        if (x > visR + NECK_EDGE_LEAN) break;
        ctx.moveTo(x, edgeTop); ctx.lineTo(x - NECK_EDGE_LEAN, edgeBottom);
      }
      ctx.stroke();
      ctx.lineCap = "round";
    }

    // The last bar closes with a final bar line: thin, then thick — the fret itself on the neck.
    const endX = measureEndPx[measureEndPx.length - 1];
    if (endX !== undefined && endX >= visL && endX <= visR) {
      ctx.strokeStyle = withAlpha(inkColor, 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(endX - 7, barTop); ctx.lineTo(endX - 7, barBottom); ctx.stroke();
      if (!isNeck) {
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(endX - 1.5, barTop); ctx.lineTo(endX - 1.5, barBottom); ctx.stroke();
      }
    }
    ctx.lineCap = "butt";
  }

  // Track last rendered note pos per string for slide lines: string# → { x, y, slideOut }
  stringLastPos.clear();
  // Right edge of the last chord tag drawn — see the pick marks below.
  let chordTagEnd = -Infinity;

  // Binary search for first visible beat, then scan forward
  let startIdx = 0;
  if (renderBeats.length > 0) {
    let lo = 0, hi = renderBeats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xMap.xs[mid + 1] < visL) lo = mid + 1; else hi = mid;
    }
    startIdx = lo;
  }

  // ── Beat loop ────────────────────────────────────────────────────────────
  for (let i = startIdx; i < renderBeats.length; i++) {
    const beat = renderBeats[i];
    const beatPx = xMap.xs[i];
    const beatEndPx = xMap.xs[i + 1];
    const beatW = beatEndPx - beatPx;
    // More than xMap.beatWidth where a fast run had to be spread out.
    const pxPerBeat = beat.duration > 0 ? beatW / beat.duration : xMap.beatWidth;
    // Centre of the beat's head: the rhythm lane's notehead, the pill and the
    // count under the staff share one column.
    const beatL = beatPx + BLOCK_PAD + BLOCK_H / 2;

    if (beatL > visR) break;

    const inView = beatEndPx >= visL && beatPx <= visR;
    // Not while counting in: nothing sounds yet, so the first note waits for
    // the first beat like the rest instead of lighting up under the cursor.
    const isActive = isPlaying && startWallMs !== null && countInRemaining === 0 && cursorPos >= beatPx && cursorPos < beatEndPx;
    // Pitch-detection visuals (hit / miss / progressive fill) only render once the
    // cursor has reached this beat in the current pass. Note keys carry no
    // repetition index, so without this gate a not-yet-played upcoming tile would
    // inherit the current pass's hit state. cursorPos is tile-local, so a future
    // tile has a negative local cursor and is suppressed until the cursor enters it.
    const reached = cursorPos >= beatPx;
    // Played and gone, as against the beat the cursor stands on.
    const isBehind = cursorPos >= beatEndPx;

    // Chord name first, under everything this beat draws live (timing labels,
    // hit flashes). A long name can run into the next beats' columns; their pick
    // marks then give way to it (below) instead of being drawn through its text.
    const chordTagBefore = chordTagEnd;
    if (beat.chordName && inView && showChordNames) {
      const tagX = beatL + CHORD_TAG_X;
      const tagY = seeThrough ? 29 : STAFF_TOP - BLOCK_H / 2 - CHORD_TAG_GAP - CHORD_TAG_H;
      chordTagEnd = drawChordTag(beat.chordName, tagX, tagY);
      // Beats come in order, so the last one the cursor has reached stands.
      if (reached) currentChordTag = { x: tagX + tileOff, y: tagY, w: chordTagEnd - tagX };
    }

    // Rhythm notation
    if (inView && showRhythmLane) {
      // The written value, not the sounding length — a triplet eighth sounds for
      // 1/3 of a beat but is drawn as an eighth (the "3" bracket says the rest).
      const dur = beat.writtenDuration ?? beat.duration;
      ctx.strokeStyle = RHYTHM_COLOR;
      ctx.fillStyle = RHYTHM_COLOR;

      if (beat.isRest) {
        const warnThisBeat = showRestWarning && isActive;
        if (warnThisBeat) {
          // Subtle amber column tint
          ctx.fillStyle = withAlpha(restWarnColor(), 0.07);
          // Down to the counting row, as the cursor stops there, not through it.
          const restColH = showCounting && !hideNotes && countRowY() <= BASE_H - 6 ? countRowY() - CURSOR_COUNT_CLEAR : viewH;
          ctx.fillRect(beatPx, 0, beatW, restColH);
        }
        // The rest itself turns amber — the colour goes in, as drawRestSymbol sets its own.
        drawRestSymbol(beatL, dur, warnThisBeat ? withAlpha(restWarnColor(), 0.95) : RHYTHM_COLOR);
        if (warnThisBeat) {
          // A "!" beside the rest — above it there is no room before the board's top edge.
          ctx.font = "bold 11px Inter, sans-serif";
          ctx.fillStyle = restWarnColor();
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          drawText("!", beatL + 9, (STEM_TOP_Y + RHY_HEAD_Y) / 2 + 2);
          // Reset colors
          ctx.strokeStyle = RHYTHM_COLOR;
          ctx.fillStyle = RHYTHM_COLOR;
        }
      } else if (dur >= 4.0) {
        // Whole note — open notehead, no stem.
        if (bravuraReady) {
          drawGlyph(GLYPH_NOTEHEAD.whole, beatL, RHY_HEAD_Y);
        } else {
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(beatL, RHY_HEAD_Y, RHY_HEAD_R * 1.5, RHY_HEAD_R, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Stem — shared by half, quarter and shorter notes. As in engraved music
        // it rises from the notehead's right edge, not through its middle (SMuFL
        // noteheadBlack is 1.18 staff spaces wide, a staff space is ¼ em, and the
        // stem attaches 0.168 sp above the head's centre).
        const sp = RHY_GLYPH_PX / 4;
        const stemX = beatL + stemFromHead();
        ctx.lineWidth = RHY_STEM_W;
        ctx.lineCap = "butt";
        ctx.beginPath();
        ctx.moveTo(stemX, RHY_HEAD_Y - (bravuraReady ? 0.168 * sp : 0));
        ctx.lineTo(stemX, STEM_TOP_Y);
        ctx.stroke();

        if (dur >= 2.0) {
          // Half note — open notehead.
          if (bravuraReady) drawGlyph(GLYPH_NOTEHEAD.half, beatL, RHY_HEAD_Y);
          else { ctx.beginPath(); ctx.arc(beatL, RHY_HEAD_Y, RHY_HEAD_R, 0, Math.PI * 2); ctx.stroke(); }
        } else {
          // Quarter or shorter — filled notehead …
          if (bravuraReady) drawGlyph(GLYPH_NOTEHEAD.black, beatL, RHY_HEAD_Y);
          else { ctx.beginPath(); ctx.arc(beatL, RHY_HEAD_Y, RHY_HEAD_R, 0, Math.PI * 2); ctx.fill(); }

          // … and either a beam to the neighbour, or a flag for an isolated note.
          const flags = dur < 0.25 ? 3 : dur < 0.5 ? 2 : dur < 1.0 ? 1 : 0;
          const isBeamed = beat.beamRight || beat.beamRight2 || beat.prevBeamRight || beat.prevBeamRight2;
          if (flags > 0 && !isBeamed && bravuraReady) {
            // Isolated note → one real flag glyph (8th / 16th / 32nd).
            drawGlyph(GLYPH_FLAG_UP[flags] ?? GLYPH_FLAG_UP[3], stemX - RHY_STEM_W / 2, STEM_TOP_Y, "left", "alphabetic");
          } else {
            for (let f = 0; f < flags; f++) {
              const beamY = STEM_TOP_Y + f * (BEAM_H + BEAM_GAP);
              const drawRight = f === 0 ? beat.beamRight : beat.beamRight2;
              const leftBeam = f === 0 ? beat.prevBeamRight : beat.prevBeamRight2;

              if (drawRight) {
                // Spans stem to stem, covering both stems' full thickness.
                ctx.fillStyle = RHYTHM_COLOR;
                ctx.fillRect(stemX - RHY_STEM_W / 2, beamY, beatW + RHY_STEM_W, BEAM_H);
              } else if (!leftBeam) {
                ctx.strokeStyle = RHYTHM_COLOR;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(stemX, beamY);
                ctx.bezierCurveTo(stemX + 10, beamY + 3, stemX + 8, beamY + 8, stemX + 2, beamY + 12);
                ctx.stroke();
              }
            }
          }
        }
      }

      // Augmentation dots, to the right of the notehead (or rest).
      if (beat.dots) {
        const dotY = beat.isRest ? (STEM_TOP_Y + RHY_HEAD_Y) / 2 : RHY_HEAD_Y - 1;
        for (let d = 0; d < beat.dots; d++) {
          ctx.beginPath();
          ctx.arc(beatL + RHY_HEAD_R + 5 + d * 5, dotY, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Picking direction — grouped with the technique markers, since that's what
    // it is: a hint about how to play the beat, not part of the notation itself.
    if (inView && beat.pickStroke && showTechniqueLabels && !hideNotes && beatL - PICK_W / 2 >= chordTagBefore) {
      drawPickStroke(beat.pickStroke, beatL);
    }

    // Notes
    if (inView && !hideNotes) {
      const scale = devicePx;
      // Block coordinates — same for all notes in this beat
      // On whole device pixels, like the scroll itself.
      const boardX = contentLeft + tileOff;
      const blockX = toPixel(beatPx + BLOCK_PAD + boardX) - boardX;
      const rawW = beatW - BLOCK_PAD - BLOCK_GAP;
      const blockW = toPixel(Math.max(BLOCK_H, rawW)); // min size = square pill for tiny notes
      const blockRX = blockX + blockW;         // right edge (for slide tracking)

      // Badge Y: above the topmost block in this beat
      const bendBadgeY = beat.topNoteY - BLOCK_H / 2 - 28;

      // A chord is one strum, so it is drawn as one thing: its fret numbers
      // stacked where it is struck, and a single box for as long as it rings
      // (see drawChordBox) — its notes get heads and no tails, whatever the
      // tail setting.
      const isChordBox = beat.notes.length >= CHORD_BOX_MIN_NOTES;
      // The pace a held note's fill runs at here (liveFillDrawnBeat).
      const beatsPerSec = tempoAt(beat.offsetX) / 60;
      // How far the colour of this beat's unhit notes has drained.
      const drained = isBehind ? playedDrain(cursorPos - beatEndPx, pxPerBeat * beatsPerSec) : 0;
      // How far down its keys are: up till the cursor comes to them, then down for good.
      const pressed = isBehind ? 1 : isActive ? keyPress(cursorPos - beatPx, pxPerBeat * beatsPerSec) : 0;
      // Set when the box below drew each string's ring, let ring included.
      let chordRings = false;
      if (isChordBox) {
        let top = Infinity;
        let bottom = -Infinity;
        let held = 0;
        let allMissed = true;
        for (const note of beat.notes) {
          top = Math.min(top, note.noteY);
          bottom = Math.max(bottom, note.noteY);
          const liveFill = reached ? liveFillOn(liveFills, note.noteKey, tile) : undefined;
          const hit = reached && (!!tileHit[note.noteKey] || !!liveFill);
          // A streamed fill is known for this frame; any other is last frame's,
          // which the heads below update.
          const fill = isOutgoing ? blockW
            : liveFill ? heldFillWidth(liveFillDrawnBeat(liveFill, fillRenderSec, beatsPerSec), beatPx, beat.offsetX, pxPerBeat, blockX, blockW)
              : (noteVisualFill.get(note.noteKey) ?? 0);
          if (hit) held = Math.max(held, fill);
          if (hit || !(reached && tileMissed[note.noteKey])) allMissed = false;
        }
        drawChordBox(blockX, blockW, top, bottom, isActive, held, allMissed ? 0.4 : 1, pressed);
        if (isActive) {
          const pad = RINGING_HEAD_PAD;
          ringingBodies.push({
            x: blockX + tileOff - pad,
            y: top - BLOCK_H / 2 - pad,
            w: blockW + pad,
            h: bottom - top + BLOCK_H + pad * 2,
            r: BLOCK_CORNER + pad - 1,
          });
        }
        // Inside the box each string rings on in its own colour.
        const ringX = blockX + toPixel(BLOCK_H / 2);
        const ringW = toPixel(blockW - BLOCK_H / 2 - CHORD_BOX_PAD - 2);
        if (ringW > BLOCK_H) {
          const ringH = toPixel(Math.max(6, Math.round(BLOCK_H * 0.42)));
          const ringAlpha = TAIL_ALPHA * (allMissed ? 0.4 : 1);
          ctx.translate(ringX, 0);
          for (const note of beat.notes) {
            // A string hit or missed shows it along its ring, as a single note's
            // tail does.
            const hit = reached && (!!tileHit[note.noteKey] || !!liveFillOn(liveFills, note.noteKey, tile));
            const missed = reached && !hit && !!tileMissed[note.noteKey];
            // Let ring runs the string's ring on out of the box, dying away — in
            // its colour for as long as it does.
            const reach = letRingReach(note, beatW);
            const rings = reach > 0 && cursorPos < blockX + blockW + reach;
            const ringColor = missed ? missTone().fill : hit || rings ? note.color : playedColor(note.color, drained);
            const ringY = toPixel(note.noteY - ringH / 2);
            ctx.globalAlpha = ringAlpha;
            if (reach > 0) {
              const runW = ringW + reach;
              const fade = ctx.createLinearGradient(0, 0, runW, 0);
              fade.addColorStop(0, ringColor);
              fade.addColorStop(ringW / runW, ringColor);
              fade.addColorStop(1, withAlpha(ringColor, 0));
              ctx.fillStyle = fade;
              drawPill(0, ringY, ringW + reach, ringH, ringH / 2);
              ctx.fill();
            } else {
              drawBar(ctx, scale, 0, ringW, ringY, ringH, ringColor);
            }
            // Lit as far as the chord has been held.
            const litW = blockX + held - ringX;
            if (hit && litW > 0) {
              ctx.save();
              ctx.beginPath();
              ctx.rect(0, ringY, litW, ringH);
              ctx.clip();
              ctx.globalAlpha = 1;
              ctx.fillStyle = withAlpha(hitFill, CHORD_RING_HIT_ALPHA);
              drawPill(0, ringY, ringW + reach, ringH, ringH / 2);
              ctx.fill();
              ctx.restore();
            }
            ctx.globalAlpha = 1;
            drawTailGloss(BLOCK_H / 2, ringW, ringY, isBehind);
          }
          ctx.translate(-ringX, 0);
          ctx.globalAlpha = 1;
          chordRings = true;
        }
      }
      // ── Ties — a note held on from the beat before ──────────────────────
      // Nothing is picked here, so there is no head: the held note's tail runs
      // on along its string, from where the block before ended to where this
      // one does. Over a bar line the fret comes again in brackets, as tab
      // writes it. Played, it keeps its colour if the note it holds was hit.
      if (beat.ties?.length) {
        const tieH = toPixel(Math.max(6, Math.round(BLOCK_H * 0.42)));
        const tieX0 = blockX - BLOCK_PAD - BLOCK_GAP;
        for (const tie of beat.ties) {
          const originHit = reached && !!tie.originKey
            && (!!tileHit[tie.originKey] || !!liveFillOn(liveFills, tie.originKey, tile));
          const tieDrained = originHit ? 0 : drained;
          const tieY = toPixel(tie.noteY - tieH / 2);
          ctx.globalAlpha = TAIL_ALPHA * (seeThrough ? 1 - 0.42 * tieDrained : 1);
          drawBar(ctx, scale, tieX0, blockX + blockW, tieY, tieH, playedColor(tie.color, tieDrained));
          ctx.globalAlpha = 1;
          drawTailGloss(tieX0, blockX + blockW, tieY, isBehind);
          if (tie.opensBar) {
            const label = `(${tie.fret})`;
            drawMark(label, blockX + markWidth(label) / 2, tie.noteY);
          }
          // A slur or slide after the held note starts where it stops ringing.
          const held = stringLastPos.get(tie.noteY);
          if (held) stringLastPos.set(tie.noteY, { ...held, x: blockX + blockW });
        }
      }

      // Heads sized for a tail: a chord's, or every note's with tails on.
      const headsOnly = noteTails || isChordBox;
      const pillH = toPixel(BLOCK_H);

      for (const note of beat.notes) {
        const hitVal = reached ? tileHit[note.noteKey] : undefined;
        // Streamed from the matching loop: a hit shows before React's copy of it.
        const liveFill = reached ? liveFillOn(liveFills, note.noteKey, tile) : undefined;
        const isHit = !!hitVal || !!liveFill;
        const noteTiming = isHit ? currentTiming(noteTimings[note.noteKey], liveFill) : undefined;
        const isDead = note.isDead;
        const isHarm = !!(note.harmonicType && note.harmonicType > 0);
        const dyn = hasDynamics && note.dynamics !== undefined ? note.dynamics : 1.0;
        const ghostAlpha = 1.0; // Disabled transparency for ghost notes
        const dynAlpha = hasDynamics && note.dynamics !== undefined ? 0.3 + 0.7 * dyn : 1.0;
        const isMissed = reached && !isHit && !!tileMissed[note.noteKey];
        const baseAlpha = dynAlpha * ghostAlpha * (seeThrough ? 1 - 0.42 * drained : 1);
        // The string's colour, gone once the note was played without a hit.
        const stringColor = isHit ? note.color : playedColor(note.color, drained);
        // Drawn in place of the string's colour for the head, tail and edge.
        const noteColor = isMissed ? missTone().fill : stringColor;
        // A key the cursor presses, and what still shows of the edge under it. In
        // a chord it is the box that has the edge; a harmonic is an outline.
        const down = isHit ? 1 : pressed;
        const lip = isChordBox || isHarm ? 0 : KEY_LIP * (1 - down);

        const blockY = toPixel(note.noteY - BLOCK_H / 2 + (isHarm ? 0 : keyShift(down)));
        // A note is drawn as a solid "head" (where you pick it, carrying the fret
        // number) plus a slimmer "tail" running along the string for
        // as long as it rings — onset and length read at a glance instead of every
        // note being one same-looking bar. With tails off ("Solid bar") the head
        // simply spans the whole block, as the tab used to draw it.
        const baseFs = 13 * fretFontScale;
        const fs = hasDynamics ? Math.max(9, Math.round(baseFs * (0.75 + 0.25 * dyn))) : Math.round(baseFs);
        const labelChars = (isDead ? 1 : note.fret.toString().length) + (note.isGhost ? 2 : 0);
        // The head its number needs.
        const numberW = Math.max(BLOCK_H, Math.ceil(labelChars * fs * 0.62 + 10));
        const headW = headsOnly ? Math.min(blockW, toPixel(numberW)) : blockW;
        const tailH = toPixel(Math.max(6, Math.round(BLOCK_H * 0.42)));
        const tailY = toPixel(note.noteY - tailH / 2);
        const tailX = blockX + toPixel(headW / 2);
        const tailW = blockX + blockW - tailX;
        // A tail poking out less than its own thickness read as a blob stuck to
        // the head (every sixteenth in a run had one): a short note is just its
        // head. A slide keeps it, since its tail bends on into the next head.
        const hasTail = noteTails && !isChordBox && blockW - headW > (note.slideOut ? 4 : tailH);
        // A note that slides on bends the end of its tail into the next head.
        const slideBend = hasTail && note.slideOut ? slideBendFor(i, note, tailX, blockX + headW, tailH) : null;
        // Let ring: the sound outlasts the note, so its tail runs on and dies
        // away — one shape, so the run-on doesn't knot where two would overlap.
        const ringReach = letRingReach(note, beatW);
        const ringInTail = hasTail && !slideBend && ringReach > 0;
        // Still ringing past the cursor, it keeps its colour: greyed, the part the
        // cursor hasn't come to, which nothing dims, stood out white.
        const tailColor = !isMissed && ringReach > 0 && cursorPos < blockX + blockW + ringReach ? note.color : noteColor;
        const tailPath = (dx = 0) => {
          if (slideBend) slideTailPath(slideBend, note.noteY, tailH, dx);
          else pillPath(tailX - dx, tailY, tailW, tailH, tailH / 2);
        };
        const notePath = () => {
          ctx!.beginPath();
          pillPath(blockX, blockY, headW, pillH, BLOCK_CORNER);
          if (hasTail) tailPath();
        };
        // Bar mode keeps the label in the left "head" of a long block, and in the
        // middle of one that is hardly longer than the head.
        const labelX = blockX + (headsOnly ? headW : blockW < numberW * 1.8 ? blockW : numberW) / 2;

        // The note before this one on the string — slurs and the slide marker
        // are drawn from it.
        const prev = stringLastPos.get(note.noteY);

        // A slide in from nowhere has no note before it to bend a tail from, so
        // the note brings its own: a short run-up that fades in on the string
        // and bends into the head the same way — up into it from below, down
        // into it from above. The head, drawn next, covers where it lands.
        if (note.slideIn && note.slideIn > 0 && !(prev && prev.slideOut > 0)) {
          const reach = (BLOCK_H - tailH) / 2;
          const xs = blockX - SLIDE_IN_RUN;
          const runUp: SlideBend = {
            x0: xs,
            xs,
            xe: blockX + BLOCK_CORNER,
            lift: note.slideIn === 1 ? -reach : reach,
          };
          const runColor = isHit ? hitFill : stringColor;
          let runFill: CanvasGradient | string = runColor;
          // One flat colour on the lite board, as for the tails.
          if (!lite && runColor.length === 7 && runColor[0] === "#") {
            runFill = ctx.createLinearGradient(xs, 0, blockX, 0);
            runFill.addColorStop(0, withAlpha(runColor, 0));
            runFill.addColorStop(0.7, runColor);
          }
          ctx.globalAlpha = baseAlpha * (lite ? 0.6 : 0.85);
          ctx.fillStyle = runFill;
          ctx.beginPath();
          slideTailPath(runUp, note.noteY, tailH);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // ── Choose fill color ────────────────────────────────────────────
        let fillColor = noteColor;

        // Intonation (exercises that score it): a held note's tuner follows
        // the live pitch while it rings, and its fill takes the colour of how
        // in tune it is — live first, then the grade it settled on.
        const isHeldNote = !note.isBend && !note.isRelease && !isDead;
        const liveTune = isHeldNote && livePitch?.kind === "note" && livePitch.noteKey === note.noteKey && reached && !isOutgoing
          ? livePitch
          : null;
        let tuner = noteTuners.get(note.noteKey);
        if (liveTune) {
          if (!tuner || tuner.tile !== tile) {
            tuner = { tile, cents: liveTune.cents ?? 0, lockAt: null };
            noteTuners.set(note.noteKey, tuner);
          }
          if (liveTune.cents !== null) {
            tuner.cents += (liveTune.cents - tuner.cents) * 0.3;
            if (tuner.lockAt === null && Math.abs(tuner.cents) <= TUNER_LOCK_CENTS) tuner.lockAt = frameNow;
          }
        }
        const intonationVerdict = isHeldNote ? noteTiming?.intonation : undefined;
        const finalHitColor = intonationVerdict
          ? intonationColor(intonationVerdict.grade)
          : liveTune && tuner ? intonationColorForCents(tuner.cents) : hitFill;
        // The earlier of the two hit times: React's copy lands a flush later.
        const reactHitAt = visual.hitTimestamps[note.noteKey];
        const hitAt = liveFill && liveFill.hitAt !== null && (reactHitAt === undefined || liveFill.hitAt < reactHitAt) ? liveFill.hitAt : reactHitAt;
        // Only while the pop lasts. A streamed hit keeps its time for good, and
        // without the age check every note ever hit went on drawing the pop's
        // rings — faded to nothing — in every frame, for as long as it was on
        // the board: the further into a pass, the more the board had to draw.
        const isAnimatingHit = isHit && hitAt !== undefined && frameNow - hitAt < HIT_ANIM_MS;
        // A paused board repaints only when asked: once more after the pop, to clear it.
        if (isAnimatingHit) needsRedraw = true;

        // Palm-muted notes keep their string colour — the P.M. lane under the
        // staff marks them, and a grey pill read as a disabled note.
        // An open string and a dead note are drawn hollow — an outline on the
        // board's own colour — so "nothing fretted" reads before the digit does.
        // Played (or, for an open string, under the cursor) they fill in like
        // any other note: a lighter block instead of a white digit. On a light
        // board lighter is paler, and the note being played would be the
        // faintest of all — there it keeps its full colour, and the ring marks it.
        // Missed, they are the grey pill every miss is: hollow, a miss on an open
        // string was a dark hole with a grey digit, and a white blot on paper.
        const isHollow = !isHarm && !isHit && !isMissed && (isDead || (note.fret === 0 && !isActive));
        if (isHollow) fillColor = bgColor;
        else if (isHit || (isActive && !isLightBoard())) fillColor = lightenHex(noteColor, 0.72);

        // Paused, the note the cursor stands on stays as it was.
        if (isActive || (!isPlaying && reached && cursorPos < beatEndPx)) {
          ringingHeads.push({ x: blockX + tileOff, y: blockY, w: headW, inBox: isChordBox && isActive });
        }
        if (isActive && hasTail) {
          ringingBodies.push({
            x: blockX + tileOff + headW + RINGING_HEAD_PAD,
            y: tailY - RINGING_TAIL_PAD,
            w: blockW - headW + ringReach,
            h: tailH + RINGING_TAIL_PAD * 2,
            r: 0,
          });
        }

        // ── Active ring — one fine outline in the string's colour ─────────
        // (It was two soft translucent halos: a glow, where a crisp line marks
        // the note just as clearly and keeps the board clean.)
        if (isActive && !isHit) {
          const out = toPixel(ACTIVE_RING_GAP + ACTIVE_RING_W / 2);
          ctx.globalAlpha = ghostAlpha * ACTIVE_RING_ALPHA;
          drawShape(ctx, scale, blockX - out, blockY - out, headW + out * 2, pillH + out * 2, BLOCK_CORNER + out, "", note.color, ACTIVE_RING_W);
          ctx.globalAlpha = 1;
        }

        // ── Learn mode — the note to play next ───────────────────────────
        if (learnTarget && !isPlaying && !isHit && learnTarget.keys.has(note.noteKey)) {
          drawLearnHalo(blockX, blockY, headW, BLOCK_H, frameNow);
        }

        // ── Draw pill block ──────────────────────────────────────────────
        let hitAge = 0;
        if (isAnimatingHit && hitAnimations) {
          hitAge = Math.min(1, (Date.now() - hitAt!) / HIT_ANIM_MS);
        }

        // Timing, shown as words and position rather than as a colour — only
        // for hits plainly off the beat (timingHintFor); any other hit looks
        // like any other hit. Late: the fill starts at the attack, leaving the
        // note's front open. Both: a short "Early"/"Late" over the note that
        // fades right away — and a hit close to the beat earns a green "+".
        const timing = timingHints ? noteTiming : undefined;
        const isOffBeat = timing?.hint === "early" || timing?.hint === "late";
        const offBeatPx = timing && isOffBeat && timing.offsetBeats !== null
          ? timing.offsetBeats * pxPerBeat
          : 0;
        const fillStartW = Math.max(0, Math.min(blockW - 2, offBeatPx));

        let fillW = 0;
        if (isHit && isOutgoing) {
          // Frozen tail strictly behind the cursor: keep notes fully filled and
          // never touch the live cache (its note key is shared with other tiles).
          fillW = blockW;
        } else if (liveFill) {
          // Streamed: drawn between the matching loop's own steps, a little
          // behind the clock (liveNoteFills.ts) — it grows at the cursor's pace
          // and stops exactly where the note stopped ringing.
          fillW = heldFillWidth(liveFillDrawnBeat(liveFill, fillRenderSec, beatsPerSec), beatPx, beat.offsetX, pxPerBeat, blockX, blockW);
        } else if (isHit) {
          // Green fills up to how far the note was actually SUSTAINED. `hitVal` is
          // the beat matching last confirmed the correct pitch still ringing — it
          // advances only while you hold the note and freezes the instant you stop,
          // so the fill stops exactly where you stopped instead of racing the cursor
          // to the end. Without a streamed fill (learn mode, hunts) this copy is
          // all there is, refreshed at ~20Hz: ease the drawn width toward it, and
          // never rewind — a hit only ever grows.
          // hitVal is a beat; past this beat's end the fill is clamped below anyway.
          const heldX = typeof hitVal === 'number' ? beatPx + (hitVal - beat.offsetX) * pxPerBeat : cursorPos;
          const targetFill = Math.max(0, Math.min(blockW, heldX - blockX));
          const prevFill = noteVisualFill.get(note.noteKey) || 0;
          fillW = Math.max(prevFill, prevFill + (targetFill - prevFill) * 0.4);
          noteVisualFill.set(note.noteKey, fillW);
        } else if (reached && !isOutgoing) {
          // Only the real (reached) live pass clears the cache; the frozen tail and
          // upcoming tiles share the same note key and must not wipe stored fill.
          noteVisualFill.delete(note.noteKey);
        }

        // A hit head is green at once, whole: lit only as far as the cursor had
        // come, the hit itself was the moment it looked least like one. What grows
        // is the tail. (A late hit still leaves the note's front open: fillStartW.)
        if (isHit && headsOnly) fillW = Math.max(fillW, headW);

        // A note filled to its end is the note's own shape in the hit colour:
        // no need to clip a rectangle to it, frame after frame, once it is full.
        const filledWhole = fillStartW === 0 && fillW >= blockW - 0.5;
        // The head alone, filled from side to side: a key in the hit colour.
        const headLit = isHit && (filledWhole || (fillStartW === 0 && fillW >= headW));

        if (isHarm) {
          // Harmonic: outlined pill, in the miss grey once missed.
          const col = isMissed ? noteColor : note.harmonicType === 1 ? stringColor : isHit ? "#e879f9" : playedColor("#e879f9", drained);
          ctx.globalAlpha = ghostAlpha;
          if (hasTail) {
            const tc = isHit ? hitFill : col;
            ctx.beginPath();
            if (ringInTail) {
              const runW = tailW + ringReach;
              const fade = ctx.createLinearGradient(tailX, 0, tailX + runW, 0);
              fade.addColorStop(0, withAlpha(tc, 0.2));
              fade.addColorStop(tailW / runW, withAlpha(tc, 0.2));
              fade.addColorStop(1, withAlpha(tc, 0));
              ctx.fillStyle = fade;
              pillPath(tailX, tailY, runW, tailH, tailH / 2);
            } else {
              ctx.fillStyle = tc + "33";
              tailPath();
            }
            ctx.fill();
          }
          ctx.strokeStyle = isHit ? hitFill : col;
          ctx.lineWidth = 2;
          ctx.fillStyle = (isHit ? hitFill : col) + "22";
          drawPill(blockX, blockY, headW, pillH, BLOCK_CORNER);
          ctx.fill();
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Progressive fill for harmonic
          if (filledWhole) {
            notePath();
            ctx.fillStyle = withAlpha(hitFill, 0.4);
            ctx.fill();
          } else if (fillW > 0) {
            ctx.save();
            notePath();
            ctx.clip();
            ctx.fillStyle = withAlpha(hitFill, 0.4);
            ctx.fillRect(blockX + fillStartW, blockY, Math.max(0, fillW - fillStartW), BLOCK_H);
            ctx.restore();
          }

        } else {
          const alpha = isHit ? 1.0 : baseAlpha;

          // Sustain tail: a bar in the string's colour, which the held note
          // fills. Dead notes keep their grey.
          if (hasTail && !ringInTail && !slideBend) {
            ctx.globalAlpha = alpha * TAIL_ALPHA;
            drawBar(ctx, scale, tailX, blockX + blockW, tailY, tailH, noteColor);
          } else if (hasTail) {
            ctx.globalAlpha = alpha * TAIL_ALPHA;
            ctx.translate(tailX, 0);
            ctx.beginPath();
            if (ringInTail) {
              // Solid to the note's end, then on to nothing.
              const runW = tailW + ringReach;
              const fade = ctx.createLinearGradient(0, 0, runW, 0);
              fade.addColorStop(0, tailColor);
              fade.addColorStop(tailW / runW, tailColor);
              fade.addColorStop(1, withAlpha(tailColor, 0));
              ctx.fillStyle = fade;
              pillPath(0, tailY, runW, tailH, tailH / 2);
            } else {
              ctx.fillStyle = noteColor;
              tailPath(tailX);
            }
            ctx.fill();
            ctx.translate(-tailX, 0);
          }

          ctx.globalAlpha = alpha;
          if (lip > 0) {
            drawShape(ctx, scale, blockX, blockY + toPixel(lip), headW, pillH, BLOCK_CORNER, keyLip(noteColor));
          }
          if (headLit) {
            drawShape(ctx, scale, blockX, blockY, headW, pillH, BLOCK_CORNER, finalHitColor);
          } else if (isHollow) {
            drawShape(ctx, scale, blockX, blockY, headW, pillH, BLOCK_CORNER, fillColor, noteColor, 2);
          } else {
            // A hairline in the pill's own colour, darker: a crisp contour on any board.
            drawShape(ctx, scale, blockX, blockY, headW, pillH, BLOCK_CORNER, fillColor, pillEdge(noteColor), 1);
          }
          // An accent is a ring round its note. (Dimming the rest of the bar
          // instead made whole stretches of the tab look switched off.)
          if (note.isAccented && hasAccentedNotes) {
            const out = toPixel(3.25);
            drawShape(ctx, scale, blockX - out, blockY - out, headW + out * 2, pillH + out * 2 + lip, BLOCK_CORNER + out, "", withAlpha(inkColor, 0.9), 1.5);
          }

          // Solid bar keeps its original sheen: a lighter strip on the top half.
          if (!headsOnly && !isHollow && !headLit) {
            ctx.fillStyle = "rgba(255,255,255,0.14)";
            drawPill(blockX + 1, blockY + 1, blockW - 2, BLOCK_H / 2 - 1, BLOCK_CORNER);
            ctx.fill();
          }

          // Progressive filling with green tied to the playback cursor
          if (filledWhole) {
            if (hasTail && !slideBend) {
              drawBar(ctx, scale, tailX, blockX + blockW, tailY, tailH, finalHitColor);
            } else if (hasTail) {
              ctx.beginPath();
              tailPath();
              ctx.fillStyle = finalHitColor;
              ctx.fill();
            }
          } else if (fillW > 0 && hasTail) {
            // A note with a tail: the head fills as the fill crosses it, then
            // the fill runs down the tail as a bar of its own with a round
            // front — no clipping, and no flat cut for a leading edge.
            ctx.fillStyle = finalHitColor;
            if (!headLit && fillStartW < headW) {
              ctx.save();
              drawPill(blockX, blockY, headW, pillH, BLOCK_CORNER);
              ctx.clip();
              ctx.fillRect(blockX + fillStartW, blockY, Math.max(0, Math.min(fillW, headW) - fillStartW), BLOCK_H);
              ctx.restore();
            }
            const edge = blockX + toPixel(fillW);
            const from = Math.max(tailX, blockX + fillStartW);
            const capR = tailH / 2;
            if (slideBend) {
              // A bent tail fills inside its own outline, so the fill takes the
              // bend with it; the spark rides the tail's middle line.
              if (fillW > headW && edge > from) {
                ctx.save();
                ctx.beginPath();
                tailPath();
                ctx.clip();
                ctx.fillRect(from, blockY, edge - from, BLOCK_H);
                ctx.restore();
                drawSustainFront(edge, note.noteY + slideBendOffset(slideBend, edge), tailH, Math.max(from, Math.min(edge, slideBend.xs)), liveFill ? liveFill.spark : 0, frameNow);
                ctx.globalAlpha = alpha;
              }
            } else if (fillW > headW && edge - capR > from) {
              drawBar(ctx, scale, from, edge, tailY, tailH, finalHitColor);
              drawSustainFront(edge - capR, note.noteY, tailH, from, liveFill ? liveFill.spark : 0, frameNow);
              ctx.globalAlpha = alpha;
            }
          } else if (fillW > 0 && !headLit) {
            ctx.save();
            notePath();
            ctx.clip();

            // The solid green fill — from where the note was played on
            ctx.fillStyle = finalHitColor;
            ctx.fillRect(blockX + fillStartW, blockY, Math.max(0, fillW - fillStartW), BLOCK_H);
            
            // White shining leading edge of the fill
            const sweepW = 12;
            const sweepX = blockX + fillW - sweepW;
            if (!headsOnly && sweepX > blockX - sweepW && fillW < blockW) {
              const sweepGrad = ctx.createLinearGradient(sweepX, 0, sweepX + sweepW, 0);
              sweepGrad.addColorStop(0, "rgba(255,255,255,0)");
              sweepGrad.addColorStop(1, "rgba(255,255,255,0.85)");
              ctx.fillStyle = sweepGrad;
              ctx.fillRect(sweepX, blockY, sweepW, BLOCK_H);
            }

            ctx.restore();
          }

          ctx.globalAlpha = 1;

          // The spark burns while the fill moves and dies down when it stops;
          // a fill that reaches the note's end sets off its closing animation.
          if (liveFill && !isOutgoing) {
            const moving = isPlaying && fillW > liveFill.drawnW + 0.01 && fillW < blockW - 0.5;
            liveFill.spark += ((moving ? 1 : 0) - liveFill.spark) * SUSTAIN_SPARK_EASE;
            liveFill.drawnW = fillW;
            if (hasTail && filledWhole && liveFill.doneAt === null) liveFill.doneAt = frameNow;
            if (hasTail && !sustainIsCalm()) {
              const doneAge = liveFill.doneAt !== null ? (frameNow - liveFill.doneAt) / SUSTAIN_DONE_MS : 1;
              if (doneAge < 1) {
                drawSustainDone(tailX, blockX + blockW - tailH / 2, note.noteY, doneAge, frameNow);
                needsRedraw = true;
              }
            }
          }

        }

        // ── Gloss — the light on the key's face, over its colour and its fill ─
        // A solid bar has a sheen of its own, and a hollow pill no face.
        if (headsOnly && !isHollow && !isHarm && !lite) {
          const gloss = isBehind ? GLOSS_ALPHA_PLAYED : isLightBoard() ? GLOSS_ALPHA_LIGHT : GLOSS_ALPHA;
          ctx.globalAlpha = isHit ? 1 : baseAlpha;
          drawKeyGloss(blockX, blockY, headW, gloss);
          ctx.globalAlpha = 1;
        }
        if (hasTail && !slideBend && !isHarm) {
          ctx.globalAlpha = isHit ? 1 : baseAlpha;
          drawTailGloss(blockX + headW, blockX + blockW, tailY, isBehind);
          ctx.globalAlpha = 1;
        }

        // ── Timing label over the note, fading right away ─────────────────
        // "Early"/"Late" in the board's ink, a dead-on "+" in the hit colour.
        // One label per beat: a chord's notes share one attack, so only its top
        // note speaks for it.
        const timingLabel = isHit && timingHints && note.noteY === beat.topNoteY
          ? timingLabels.get(note.noteKey)
          : undefined;
        if (timingLabel) {
          const age = Math.min(1, (frameNow - timingLabel.at) / TIMING_LABEL_MS);
          const isPerfect = timingLabel.kind === "perfect";
          ctx.save();
          ctx.globalAlpha = 0.9 * (1 - age * age);
          ctx.fillStyle = isPerfect ? hitGlow : inkColor;
          ctx.font = isPerfect ? "700 15px Inter, sans-serif" : "600 11px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          drawText(
            isPerfect ? "+" : timingLabel.kind === "early" ? "Early" : "Late",
            blockX + headW / 2,
            blockY - 4 - age * 6,
          );
          ctx.restore();
        }

        // ── Early / late arrow under the note, for the rest of the pass ─────
        if (offBeatPx !== 0 && note.noteY === beat.topNoteY) {
          drawTimingArrow(blockX + headW / 2, blockY + BLOCK_H + 7, offBeatPx < 0, timing!.grade <= 1);
        }

        // ── Note tuner while it rings, then the verdict if it was off ───────
        if (liveTune && tuner && !intonationVerdict) {
          const lockAge = tuner.lockAt !== null ? (frameNow - tuner.lockAt) / BEND_LOCK_PULSE_MS : null;
          const { cents } = tuner;
          const tunerX = blockX + headW / 2;
          const overRhythm = showRhythmLane && blockY - 4 - TUNER_R < RHY_HEAD_Y + RHY_HEAD_R;
          const isBeamed = beat.beamRight || beat.beamRight2 || beat.prevBeamRight || beat.prevBeamRight2;
          const drawTuner = () => {
            if (overRhythm) clearRhythmFor(tunerX, blockY, isBeamed);
            drawNoteTuner(tunerX, blockY - 4, cents, lockAge);
          };
          if (isActive) liveMarks.push({ tileOff, draw: drawTuner });
          else drawTuner();
        } else if (intonationVerdict && intonationVerdict.grade < 3 && intonationVerdict.cents !== null) {
          drawIntonationVerdict(blockX + headW / 2, blockY - 5, intonationVerdict.grade, intonationVerdict.cents);
        }

        // ── Bend gauge: how far the string has been bent, live ──────────────
        if ((note.isBend && !note.isPreBend) || note.isRelease) {
          const kind = note.isRelease ? "release" : "bend";
          const live = livePitch && livePitch.noteKey === note.noteKey && reached && !isOutgoing ? livePitch : null;
          let gauge = bendGauges.get(note.noteKey);
          if (live) {
            // A note played again in a new pass starts its gauge over.
            if (!gauge || gauge.tile !== tile) {
              gauge = { tile, amount: 0, locked: false, lockAt: 0 };
              bendGauges.set(note.noteKey, gauge);
            }
            if (live.amount !== null) {
              gauge.amount += (live.amount - gauge.amount) * 0.35;
              if (!gauge.locked && live.amount >= 0.85 && live.cents !== null && Math.abs(live.cents) <= BEND_LOCK_CENTS) {
                gauge.locked = true;
                gauge.lockAt = frameNow;
              }
            }
          }
          if (gauge && gauge.tile === tile && reached && !isOutgoing) {
            const x0 = blockX + headW + 3;
            const w = Math.max(26, Math.min(56, blockW - headW - 10));
            const verdict = noteTiming?.intonation ?? null;
            const lockAge = gauge.locked ? (frameNow - gauge.lockAt) / BEND_LOCK_PULSE_MS : null;
            // Locked in or graded in tune → the hit green; graded off → the
            // board's ink; still on its way → the string's own colour.
            const color = verdict
              ? intonationColor(verdict.grade)
              : gauge.locked ? hitFill : stringColor;
            const { amount } = gauge;
            const drawGauge = () => drawBendGauge(kind, x0, blockY + 2, w, 26, amount, color, lockAge, verdict);
            if (isActive) liveMarks.push({ tileOff, draw: drawGauge });
            else drawGauge();
            if (lockAge !== null && lockAge < 1) needsRedraw = true;
          }
        }

        // ── Hit animation — a flash, and one ring going out from the head ─────────
        if (isAnimatingHit && hitAnimations) {
          const eased = 1 - (1 - hitAge) * (1 - hitAge); // Quad ease-out

          // White flash over whole pill at start
          if (hitAge < 0.2) {
            const flashA = (1 - hitAge / 0.2) * 0.7;
            ctx.globalAlpha = flashA;
            ctx.fillStyle = "#ffffff";
            notePath();
            ctx.fill();
            ctx.globalAlpha = 1;
          }

          // A chord's rings stay off each other's strings.
          const out = eased * (isChordBox ? HIT_RING_REACH_CHORD : HIT_RING_REACH);
          ctx.strokeStyle = withAlpha(hitGlow, (1 - hitAge) * 0.8);
          ctx.lineWidth = Math.max(0.5, 3 * (1 - hitAge));
          drawPill(blockX - out, blockY - out, headW + out * 2, BLOCK_H + out * 2, BLOCK_CORNER + out);
          ctx.stroke();
        }

        // ── Fret label ────────────────────────────────────────────────────
        // A dead note is an "x" where the fret goes, as tab writes it, on a
        // hollow pill in its string's colour — a grey box with a drawn cross
        // read as a close button.
        {
          // "auto" reads the pill's own colour, so a dark palette gets light digits.
          // A hollow pill shows the board through, so its digit is in the board's ink —
          // and so is a harmonic's, whose pill is only an outline.
          ctx.fillStyle = isMissed
            ? (isHollow ? missTone().fill : missTone().digit)
            : isHollow || isHarm ? inkColor : fretTextColor === "auto" ? readableInk(stringColor) : fretTextColor;
          ctx.font = fretFont(fs);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";

          let text = isDead ? "x" : note.fret.toString();
          if (note.isGhost) text = `(${text})`;
          // A lower-case x sits low in the line; lifted, it centres like a digit.
          drawText(text, labelX, blockY + BLOCK_H / 2 + (isDead ? -1 : 0.5));
        }

        // ── Fingering badge ───────────────────────────────────────────────
        // Which fretting finger plays the note, on the note itself so a chord's
        // or a dyad's fingers can't be mixed up. It sits on the tail, right of
        // the fret number; a beat too narrow for that tucks it on the head's
        // top-right corner instead.
        if (note.finger) {
          const fitsBeside = blockW - headW >= MARK_W + 6;
          const fx = fitsBeside ? blockX + headW + 3 + MARK_W / 2 : blockX + headW - 1;
          const fy = fitsBeside ? note.noteY : blockY + 1;
          ctx.globalAlpha = baseAlpha;
          drawMark(String(note.finger), fx, fy);
          ctx.globalAlpha = 1;
        }

        // ── Technique labels ──────────────────────────────────────────────
        // Turned off as a group: skip every marker but still record this block
        // for the next note's slide line, which is note geometry, not a label.
        if (!showTechniqueLabels) {
          stringLastPos.set(note.noteY, { x: blockRX, cx: blockX + headW / 2, y: note.noteY, fret: note.fret, slideOut: note.slideOut ?? 0 });
          continue;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (note.isAccented) {
          ctx.font = ACCENT_FONT;
          ctx.fillStyle = withAlpha(inkColor, 0.75);
          drawText(">", labelX, blockY - 6);
        }
        if (note.isHammerOn || note.isPullOff) {
          const isHP = note.isHammerOn;
          const hpColor = isHit ? hitGlow : stringColor;
          const label = isHP ? "H" : "P";

          if (prev && blockX - prev.x > 4) {
            // Draw slur arc from centre of previous block to centre of this block
            const x0 = prev.cx;
            const x1 = blockX + headW / 2;
            const midX = (x0 + x1) / 2;
            // Just clear of the heads, so the arc rests on them instead of digging in.
            const slurY = note.noteY - BLOCK_H / 2 - 2;
            // On the top string a full arc and its letter would climb into the
            // rhythm lane: the arc stays flat there, and the letter goes between
            // the two heads instead — where there is room for it.
            const tucked = slurY < STAFF_TOP + STRING_SPACING / 2 && x1 - x0 - headW >= HP_TUCK_ROOM;
            const arcH = tucked ? 10 : Math.min(28, Math.max(16, (x1 - x0) * 0.4));

            ctx.strokeStyle = hpColor;
            ctx.lineWidth = 2;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x0, slurY);
            ctx.quadraticCurveTo(midX, slurY - arcH, x1, slurY);
            ctx.stroke();

            // Label at apex of arc
            // A quadratic peaks halfway to its control point — the label sits on
            // that apex, not up at the control point where it floated loose.
            // Tucked, it sits on the tail itself.
            drawMark(label, midX, tucked ? note.noteY : slurY - arcH / 2 - 1);
          } else {
            // No previous note visible – fallback to label above block
            drawMark(label, labelX, blockY - 8);
          }
        }
        if (note.isTap) {
          // A tapped note is the one the other hand plays, so it has to be
          // picked out before it reaches the cursor: a ring in the board's ink
          // round the head, and a small "T" tab on its top-left corner — on
          // the head itself, where the fret is read, and clear of the slur
          // that leaves from the head's middle. Never green: that is a hit.
          // (It used to be a 9 px green "T" at the far end of the note's tail,
          // which in a fast run sat on the next note instead.)
          ctx.globalAlpha = baseAlpha * 0.92;
          ctx.strokeStyle = inkColor;
          ctx.lineWidth = 1.5;
          drawPill(blockX - 3, blockY - 3, headW + 6, BLOCK_H + 6 + lip, BLOCK_CORNER + 3);
          ctx.stroke();
          ctx.globalAlpha = baseAlpha;
          drawMark("T", blockX - MARK_OUT_X + MARK_W / 2, blockY - MARK_OUT_Y + MARK_H / 2);
          ctx.globalAlpha = 1;
        }

        // A slid-into note carries a small tab on its top-left corner, like
        // the tap's: a slash leaning the way the pitch moved — "/" up from a
        // lower fret, the other way down from a higher one. The bent tail
        // before it shows the glide; this names it, and is all a slide in
        // from nowhere (or on a board without tails) has.
        const slidFrom = prev && prev.slideOut > 0 ? prev : null;
        if ((slidFrom || (note.slideIn && note.slideIn > 0)) && !note.isTap) {
          const rising = slidFrom ? note.fret >= slidFrom.fret : note.slideIn === 1;
          const cx = blockX - MARK_OUT_X + MARK_W / 2;
          const cy = blockY - MARK_OUT_Y + MARK_H / 2;
          ctx.globalAlpha = baseAlpha;
          drawMarkTab(cx, cy, MARK_W);
          // The board is mirrored for left-handed players; the slash is not.
          const lean = (rising ? 1 : -1) * (rightToLeft ? -1 : 1);
          ctx.lineWidth = 1.75;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(cx - 2.5, cy + 3 * lean);
          ctx.lineTo(cx + 2.5, cy - 3 * lean);
          ctx.stroke();
          ctx.lineCap = "butt";
          ctx.globalAlpha = 1;
        }

        // Harmonic: which kind, on a small tab over the head's top-right corner
        // — the tap and slide tabs take the left one. (The letters used to be
        // drawn on the head itself, straight over the fret number.)
        if (isHarm) {
          const hLabel = note.harmonicType === 1 ? "NH" : note.harmonicType === 2 ? "AH"
            : note.harmonicType === 3 ? "TH" : note.harmonicType === 4 ? "PH" : "SH";
          ctx.globalAlpha = baseAlpha;
          drawMark(hLabel, blockX + headW + MARK_OUT_X - markWidth(hLabel) / 2, blockY - MARK_OUT_Y + MARK_H / 2);
          ctx.globalAlpha = 1;
        }

        // Staccato: dot above block
        if (note.isStaccato) {
          ctx.fillStyle = isHit ? hitFill : stringColor;
          ctx.beginPath();
          ctx.arc(labelX, blockY - 7, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Let ring past a note without a tail (a short note, a chord): the same
        // run-on, starting square against the head's flat side. A slide's tail
        // already runs into the next head, so it gets none.
        if (ringReach > 0 && !ringInTail && !slideBend && !chordRings) {
          const c = isHit ? hitFill : stringColor;
          const fade = ctx.createLinearGradient(blockRX, 0, blockRX + ringReach, 0);
          fade.addColorStop(0, withAlpha(c, 0.35));
          fade.addColorStop(1, withAlpha(c, 0));
          ctx.save();
          ctx.beginPath();
          ctx.rect(blockRX, note.noteY - tailH, ringReach + 1, tailH * 2);
          ctx.clip();
          ctx.fillStyle = fade;
          ctx.globalAlpha = baseAlpha;
          ctx.beginPath();
          pillPath(blockRX - tailH, note.noteY - tailH / 2, ringReach + tailH, tailH, tailH / 2);
          ctx.fill();
          ctx.restore();
        } else if (note.isLetRing && lite) {
          // Lite board: dashes, no gradient.
          const trailEnd = Math.min(blockRX + 60, blockRX + beatW * 1.5);
          ctx.strokeStyle = stringColor;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(blockRX + 2, note.noteY);
          ctx.lineTo(trailEnd, note.noteY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }

        // Bend / pre-bend / release badge
        if (note.isBend || note.isPreBend || note.isRelease) {
          const bLabel = note.isBend
            ? (note.bendSemitones === 2 ? "full" : note.bendSemitones === 1 ? "½"
              : note.bendSemitones ? `${note.bendSemitones / 2}` : "")
            : note.isPreBend ? "PB" : "R";
          const bIcon = note.isRelease ? "\u2193" : "\u2191";
          // In the string's own colour, like the slurs; the arrow and the
          // label tell a bend, a pre-bend and a release apart.
          const bgCol = mixHex(bgColor, isHit ? hitFill : stringColor, 0.28);
          const txCol = isHit ? hitGlow : stringColor;
          // Pass blockY (top edge) so connector line ends at block top
          const badgeY = clearOfBarNumber(note.noteKey, beat.offsetX, bendBadgeY);
          const drawBadge = () => drawBendBadge(bLabel, bIcon, bgCol, txCol, labelX, badgeY, blockY);
          if (isActive) {
            liveMarks.push({
              tileOff,
              draw: () => {
                const box = drawBadge();
                if (box) liveBoxes.push({ ...box, x: box.x + tileOff });
              },
            });
          } else drawBadge();
        }

        // Vibrato – a wave running along the sustain tail (the part of the note
        // you actually shake) — in bar mode along the bar, past its number; a
        // tail-less note gets a short wave above its head.
        if (note.isVibrato) {
          const inBar = !headsOnly && blockW > numberW + VIBRATO_WAVELENGTH * 2;
          const inside = hasTail || inBar;
          const vibratoColor = inBar ? withAlpha(readableInk(stringColor), 0.5)
            : hasTail && !isHarm ? mixHexToHex(isHit ? hitFill : stringColor, "#000000", VIBRATO_SHADE)
            : isHit ? hitGlow
            : isLightBoard() ? mixHexToHex(stringColor, inkColor, VIBRATO_INK_LIGHT)
              : stringColor;
          const x0 = inBar ? blockX + numberW + 4 : hasTail ? blockX + headW + 3 : blockX;
          const x1 = inBar ? blockRX - 7 : hasTail ? blockRX - 3 : blockX + headW;
          const y = inside ? note.noteY : blockY - 5;
          const len = x1 - x0;
          if (len > 4) {
            // A long, shallow wave that stays inside the tail: a tight zigzag
            // spilling over its edges read as noise.
            const amp = inside ? tailH / 2 - 0.5 : 2;
            const cycles = Math.max(1, Math.round(len / VIBRATO_WAVELENGTH));
            const vstep = 1;

            ctx.strokeStyle = vibratoColor;
            ctx.lineWidth = 1.6;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x0, y);
            for (let i = vstep; i < len; i += vstep) {
              ctx.lineTo(x0 + i, y + Math.sin((i / len) * Math.PI * 2 * cycles) * amp);
            }
            ctx.lineTo(x1, y);
            ctx.stroke();
          }
        }

        // ── Update slide tracking (right edge of block) ───────────────────
        stringLastPos.set(note.noteY, { x: blockRX, cx: blockX + headW / 2, y: note.noteY, fret: note.fret, slideOut: note.slideOut ?? 0 });
      }
    }
  }

  // ── Counting — "1 e & a" under each beat ─────────────────────────────────
  // Below the palm-mute row, where nothing else is drawn: over the staff it
  // would run into pick marks, chord names and slur letters. Left out when wide
  // string spacing leaves no room for it on the board.
  const countY = countRowY();
  if (showCounting && !hideNotes && countY <= BASE_H - 6) {
    ctx.font = COUNT_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = startIdx; i < renderBeats.length; i++) {
      const x = xMap.xs[i] + BLOCK_PAD + BLOCK_H / 2;
      if (x > visR) break;
      const count = beatCounts[i];
      if (!count) continue;
      ctx.fillStyle = withAlpha(inkColor, count.onBeat ? 0.7 : 0.4);
      drawText(count.label, x, countY);
    }
  }

  // ── Palm-mute spans ──────────────────────────────────────────────────────
  if (showTechniqueLabels && !hideNotes) {
    for (const run of pmRuns) {
      const runL = xMap.xs[run.start];
      const runR = xMap.xs[run.end + 1];
      if (runR < visL) continue;
      if (runL > visR) break;
      const live = isPlaying && startWallMs !== null && cursorPos >= runL && cursorPos < runR;
      drawPalmMuteSpan(runL + BLOCK_PAD, xMap.xs[run.end] + BLOCK_PAD + BLOCK_H, runR - runL, live);
    }
  }

  // ── Time signature markers ───────────────────────────────────────────────
  if (timeSigMarkers.length > 0) {
    const sigMidY = STAFF_TOP + staffSpan() / 2;
    // Half the digit stack (two 14px digits ±10 px from the middle) plus half a pill.
    const sigClearance = 17 + BLOCK_H / 2;
    ctx.fillStyle = withAlpha(inkColor, 0.45);
    // Engraved numerals, like the rhythm lane above them; plain digits until
    // (or unless) the music font is in. A SMuFL numeral is two staff spaces tall
    // and centred on its baseline, so the pair stacks one space either side.
    const sigSp = TIME_SIG_PX / 4;
    ctx.font = bravuraReady ? TIME_SIG_FONT : "bold 14px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = bravuraReady ? "alphabetic" : "middle";
    // Markers run left to right: find the first in view, stop past the last.
    let lo = 0, hi = timeSigMarkers.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beatToX(xMap, timeSigMarkers[mid].x) + 10 < visL - 40) lo = mid + 1; else hi = mid;
    }
    for (let mi = lo; mi < timeSigMarkers.length; mi++) {
      const marker = timeSigMarkers[mi];
      const mx = beatToX(xMap, marker.x) + 10;
      if (mx > visR) break;
      // The digits land on the bar's opening pill. One poking out below a fret
      // read as a second note — a "4" under a "6" passed for a double stop — so
      // the signature steps aside wherever that first beat has a note under it.
      const opening = hideNotes ? undefined : renderBeats[marker.beatIdx];
      if (opening?.notes.some((n) => Math.abs(n.noteY - sigMidY) < sigClearance)) continue;
      if (bravuraReady) {
        drawText(timeSigGlyph(marker.sig[0]), mx, sigMidY - sigSp);
        drawText(timeSigGlyph(marker.sig[1]), mx, sigMidY + sigSp);
      } else {
        drawText(marker.sig[0].toString(), mx, sigMidY - 10);
        drawText(marker.sig[1].toString(), mx, sigMidY + 10);
      }
    }
  }

  // ── Tuplet brackets ──────────────────────────────────────────────────────
  if (tupletGroups.length > 0) {
    const bracketY = STEM_TOP_Y - 7;
    const tickH = 5;
    ctx.strokeStyle = RHYTHM_COLOR;
    ctx.fillStyle = RHYTHM_COLOR;
    ctx.lineWidth = 1.2;
    ctx.font = "bold 8px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Groups follow each other without overlapping, so both ends run left to
    // right: find the first that reaches into view, stop past the last.
    let lo = 0, hi = tupletGroups.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beatToX(xMap, tupletGroups[mid].x2) - 8 < visL) lo = mid + 1; else hi = mid;
    }
    for (let gi = lo; gi < tupletGroups.length; gi++) {
      const group = tupletGroups[gi];
      const x1 = beatToX(xMap, group.x1) + 8;
      const x2 = beatToX(xMap, group.x2) - 8;
      if (x1 > visR) break;
      const midX = (x1 + x2) / 2;
      const label = group.num.toString();
      if (group.beam) {
        // The beam already holds the group together: just the number, over the
        // middle of the beam. A bracket here hung at the board's top edge and
        // ran past the beam at both ends.
        const headToStem = BLOCK_PAD + BLOCK_H / 2 + stemFromHead();
        const beamMid = (beatToX(xMap, group.beam.x1) + beatToX(xMap, group.beam.x2)) / 2 + headToStem;
        ctx.font = "bold 10px Inter, sans-serif";
        drawText(label, beamMid, STEM_TOP_Y - 6);
        ctx.font = "bold 8px Inter, sans-serif";
        continue;
      }
      let numW = tupletLabelWidths.get(group.num);
      if (numW === undefined) {
        numW = ctx.measureText(label).width;
        tupletLabelWidths.set(group.num, numW);
      }
      const lw = numW + 6;
      // Left arm
      ctx.beginPath();
      ctx.moveTo(x1, bracketY + tickH);
      ctx.lineTo(x1, bracketY);
      ctx.lineTo(midX - lw / 2, bracketY);
      ctx.stroke();
      // Right arm
      ctx.beginPath();
      ctx.moveTo(midX + lw / 2, bracketY);
      ctx.lineTo(x2, bracketY);
      ctx.lineTo(x2, bracketY + tickH);
      ctx.stroke();
      // Number
      drawText(label, midX, bracketY);
    }
  }

    ctx.restore();
  } // end per-tile loop

  if (playUntilX !== null) {
    ctx.restore();
    // A closing double bar where the music stops.
    if (!hideNotes && playUntilX >= viewL && playUntilX <= viewR) {
      const top = STAFF_TOP;
      const bottom = STAFF_TOP + staffSpan();
      ctx.strokeStyle = withAlpha(inkColor, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(playUntilX - 6, top); ctx.lineTo(playUntilX - 6, bottom); ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(playUntilX - 1.5, top); ctx.lineTo(playUntilX - 1.5, bottom); ctx.stroke();
    }
  }

  // ── Progress overlay — played notes fade out into the backdrop to the left ──
  // (Wiped, not painted, on a see-through board; so is the loop's outside below.)
  if (seeThrough) ctx.globalCompositeOperation = "destination-out";
  // A left→right gradient over the already-played span: near-opaque at the left
  // edge (notes dissolve into the #09090b viewer background as they scroll off)
  // easing to fully transparent at the cursor, so the note just played stays
  // perfectly readable and only the older notes disappear. Fill only the visible
  // span (viewL..dispCursor) so the rect can't grow unbounded as the monotonic
  // cursor advances across repetitions.
  // On a standing page the same gradient would deepen as the cursor crossed
  // it, so there the played part is simply dimmed evenly — paused too: that is
  // when it is looked back at.
  if (dispCursor > 0 && pagedScroll) {
    ctx.fillStyle = withAlpha(bgColor, PAGE_PLAYED_DIM);
    const dimW = dispCursor - viewL;
    if (ringingHeads.length > 0 || currentChordTag) {
      // Clips: the played span, then everything but what is ringing, then all but
      // the chord's name — apart, as it can stand over a ringing head, and two
      // holes of one even-odd clip cancel out where they overlap.
      ctx.save();
      ctx.beginPath(); ctx.rect(viewL, 0, dimW, viewH); ctx.clip();
      ctx.beginPath(); ctx.rect(viewL - 20, -20, dimW + 40, viewH + 40);
      const pad = RINGING_HEAD_PAD;
      for (const head of ringingHeads) {
        if (!head.inBox) pillPath(head.x - pad, head.y - pad, head.w + pad * 2, BLOCK_H + pad * 2, BLOCK_CORNER + pad - 1);
      }
      for (const body of ringingBodies) pillPath(body.x, body.y, body.w, body.h, body.r);
      ctx.clip("evenodd");
      if (currentChordTag) {
        const { x, y, w } = currentChordTag;
        ctx.beginPath(); ctx.rect(viewL - 20, -20, dimW + 40, viewH + 40);
        pillPath(x - 1, y - 1, w + 2, CHORD_TAG_CLEAR_H + 2, CHORD_TAG_RADIUS + 1);
        ctx.clip("evenodd");
      }
      ctx.fillRect(viewL, 0, dimW, viewH);
      ctx.restore();
    } else {
      ctx.fillRect(viewL, 0, dimW, viewH);
    }
  } else if (dispCursor > 0) {
    const fade = ctx.createLinearGradient(viewL, 0, dispCursor, 0);
    fade.addColorStop(0,    withAlpha(bgColor, 0.98));
    fade.addColorStop(0.3,  withAlpha(bgColor, 0.82));
    fade.addColorStop(0.7,  withAlpha(bgColor, 0.4));
    fade.addColorStop(1,    withAlpha(bgColor, 0));
    ctx.fillStyle = fade;
    ctx.fillRect(viewL, 0, dispCursor - viewL, viewH);
  }
  ctx.globalCompositeOperation = "source-over";

  // ── What the player steers by, over the dimming ───────────────────────────
  for (const mark of liveMarks) {
    ctx.save();
    ctx.translate(mark.tileOff, 0);
    mark.draw();
    ctx.restore();
  }

  // ── Loop range overlay ────────────────────────────────────────────────────
  if (loopStartBeat !== null && loopEndBeat !== null && loopEndBeat > loopStartBeat) {
    const lsx = beatToX(xMap, loopStartBeat);
    const lex = beatToX(xMap, loopEndBeat);

    // Outside the loop the board fades towards its own colour, as the played
    // part does on a page — black over paper read as a grey smudge.
    ctx.fillStyle = withAlpha(bgColor, LOOP_OUTSIDE_FADE);
    if (seeThrough) ctx.globalCompositeOperation = "destination-out";
    ctx.fillRect(0, 0, lsx, viewH);
    ctx.fillRect(lex, 0, totalW - lex, viewH);
    ctx.globalCompositeOperation = "source-over";

    // Loop boundary lines, across the neck only: the fade already marks the
    // range, and a full-height line struck through the bar number.
    const loopTop = STAFF_TOP - neckPad();
    const loopBottom = STAFF_TOP + staffSpan() + neckPad();
    ctx.strokeStyle = "rgba(6,182,212,0.65)";
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(lsx, loopTop); ctx.lineTo(lsx, loopBottom); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lex, loopTop); ctx.lineTo(lex, loopBottom); ctx.stroke();

    // A loop starts on a bar line: its number, lit, says which bar comes round
    // again (the fade would grey half of it), with the loop mark after it.
    const numY = loopTop - BAR_NUMBER_LIFT;
    let startBar = lsx < 0.5 ? 0 : -1;
    for (let i = 0; i < measureEndPx.length && startBar < 0; i++) {
      if (Math.abs(measureEndPx[i] - lsx) < 0.5) startBar = i + 1;
    }
    const markX = startBar >= 0 ? drawLitBarNumber(String(startBar + 1), lsx, numY, false) + 3 : lsx + 4;
    ctx.fillStyle = markColor();
    ctx.font = "bold 11px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    drawText("⟳", markX, numY);
  }

  // ── Editor selection — mirrors the cell(s) picked in the tab editor grid ─
  // Playback owns the board while it runs, so this only shows when stopped.
  if (selection && !isPlaying) {
    const selX = beatToX(xMap, selection.startBeat);
    const selW = Math.max(6, beatToX(xMap, selection.endBeat) - selX);
    // Flipped staff swaps which end of the string range is the upper row.
    const selRows = [stringRow(selection.startString, flipStrings, stringCount), stringRow(selection.endString, flipStrings, stringCount)];
    const topY = STAFF_TOP + Math.min(...selRows) * STRING_SPACING;
    const botY = STAFF_TOP + Math.max(...selRows) * STRING_SPACING;

    // Wash over the whole staff at that beat: an empty cell has no note to ring,
    // and this is what makes the spot findable at a glance.
    ctx.fillStyle = "rgba(6,182,212,0.10)";
    ctx.fillRect(selX, STAFF_TOP - 16, selW, staffSpan() + 32);

    // Ring around the selected string(s) — the note-level "you are here".
    ctx.strokeStyle = "rgba(34,211,238,0.85)";
    ctx.lineWidth = 1.5;
    drawPill(selX - 2, topY - BLOCK_H / 2 - 3, selW + 4, botY - topY + BLOCK_H + 6, BLOCK_CORNER + 2);
    ctx.stroke();
  }

  // ── Hover seek preview — dashed line at measure snap point ───────────────
  if (hoverStartX !== null && !isPlaying) {
    // Dashed line where the cursor would jump to, across the neck only — over
    // the rhythm lane it ran through the beams and struck the bar number.
    const seekTop = STAFF_TOP - neckPad();
    ctx.strokeStyle = "rgba(6,182,212,0.55)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(hoverStartX, seekTop);
    ctx.lineTo(hoverStartX, STAFF_TOP + staffSpan() + neckPad());
    ctx.stroke();
    ctx.setLineDash([]);

    // The jump lands on a bar line, so that bar's own number says where — lit,
    // with a play mark before it.
    let measureIdx = 0;
    for (let i = 0; i < measureEndPx.length; i++) {
      if (measureEndPx[i] > hoverStartX + 1) { measureIdx = i; break; }
      measureIdx = i + 1;
    }
    drawLitBarNumber(String(measureIdx + 1), hoverStartX, seekTop - BAR_NUMBER_LIFT, true);
  }

  // ── Cursor line + beat pulse ─────────────────────────────────────────────
  if (dispCursor > 0 || isPlaying) {
    // On a whole device pixel too, so the line stays one crisp stroke.
    const cursorX = Math.round(dispCursor * devicePx) / devicePx;
    if (reportCursor) {
      // CSS px from the canvas's left edge; vscale turns a note's world y into CSS px too.
      const screenX = (contentLeft - scrollX + cursorX) * vscale;
      if (Math.abs(screenX - reportedCursorX) >= 0.5) {
        reportedCursorX = screenX;
        self.postMessage({ type: 'CURSOR', x: screenX, scale: vscale });
      }
    }
    // Paused it is simply the board's ink — red read as an error. Learn mode
    // keeps no time, so there it rests on the target in the learn colour.
    ctx.strokeStyle = seeThrough && !isLearning ? "#22d3ee" : isPlaying ? CURSOR_COLOR : isLearning ? withAlpha(learnColor(), 0.6) : withAlpha(inkColor, 0.7);
    ctx.lineWidth = isLearning || seeThrough ? 2 : 1.5;
    // It stops short of the counting row: the count under the cursor is the one
    // being read, and the line struck it through.
    const counting = showCounting && !hideNotes && countRowY() <= BASE_H - 6;
    // It runs behind the heads that are ringing, and the chord's name: across
    // them it cut through the very fret number being played.
    ctx.save();
    if (ringingHeads.length > 0 || currentChordTag) {
      ctx.beginPath();
      ctx.rect(cursorX - 4, -20, 8, viewH + 40);
      for (const head of ringingHeads) pillPath(head.x - 1, head.y - 1, head.w + 2, BLOCK_H + 2, BLOCK_CORNER + 1);
      for (const box of liveBoxes) pillPath(box.x, box.y, box.w, box.h, box.h / 3);
      if (currentChordTag) pillPath(currentChordTag.x, currentChordTag.y, currentChordTag.w, CHORD_TAG_CLEAR_H, CHORD_TAG_RADIUS);
      ctx.clip("evenodd");
    }
    ctx.beginPath();
    if (seeThrough && !lite) {
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 6 * devicePx;
    }
    const cursorBottom = seeThrough ? neckBottom : counting ? countRowY() - CURSOR_COUNT_CLEAR : viewH;
    ctx.moveTo(cursorX, 0);
    ctx.lineTo(cursorX, cursorBottom);
    ctx.stroke();
    ctx.restore();
    // A marker on top of the line, pointing down it.
    if (!isLearning) {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(cursorX - 5, 0); ctx.lineTo(cursorX + 5, 0); ctx.lineTo(cursorX, 7);
      ctx.closePath();
      ctx.fill();
    }

    if (isPlaying && beatsElapsed > 0 && !lite) {
      const bp = beatsElapsed % 1;
      if (bp < 0.3) {
        const ripple = bp * 100;
        const opacity = 1 - bp / 0.3;
        ctx.strokeStyle = `rgba(6,182,212,${opacity})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cursorX, viewH / 2, ripple, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();

  // ── Right edge, faded out (in screen space, under the gutter) ─────────────
  if (seeThrough) ctx.globalCompositeOperation = "destination-out";
  const rightFade = ctx.createLinearGradient(viewW - RIGHT_FADE, 0, viewW, 0);
  rightFade.addColorStop(0, withAlpha(bgColor, 0));
  rightFade.addColorStop(1, withAlpha(bgColor, 1));
  ctx.fillStyle = rightFade;
  ctx.fillRect(viewW - RIGHT_FADE, 0, RIGHT_FADE, viewH);
  ctx.globalCompositeOperation = "source-over";

  // ── Pinned tuning gutter (drawn on top of the scrolled content) ──────────
  // Light the strings at / just ahead of the cursor. wrappedCursor is tile-0
  // pixel space, so the map turns it back into the cursor beat.
  if (withGutter) drawTuningGutter(activeTuningStrings(xToBeat(xMap, wrappedCursor)));
  };

  // ── Whole, or only what changed ──────────────────────────────────────────
  const target = canvas;
  const canReuse = target !== null && typeof OffscreenCanvas !== "undefined" && target instanceof OffscreenCanvas;
  const scrollPx = Math.round(scrollX * devicePx);
  let reused = false;
  if (target && canReuse && layoutLeftReach <= REUSE_MAX_REACH && isPlaying && countInRemaining === 0 && learnTarget === null && glide === null && pageTurn === null) {
    const widthPx = target.width;
    const heightPx = target.height;
    // First column with nothing but notes the cursor hasn't reached.
    const aheadPx = Math.max(0, Math.ceil((contentLeft + reachedRight(dispCursor, wrappedCursor) - scrollX) * devicePx) + 1);
    const movedPx = scrollPx - reuseScrollPx;
    // What the last frame drew ahead of the cursor is now movedPx further left.
    const fromPx = Math.max(aheadPx, reuseAheadPx - movedPx);
    // A strip looks this far past its own edges for beats that draw into it;
    // a beat that came into range this frame draws back over columns that
    // scrolled in before it did, and those are drawn again with the new strip.
    const reach = Math.max(REUSE_OVERHANG, layoutLeftReach + 40);
    const backPx = movedPx > 0
      ? Math.ceil(Math.max(0, enteredLeftReach(reuseViewRight, viewR, seamless) - REUSE_FREE_REACH) * devicePx)
      : 0;
    // The faded right edge is drawn again, never copied: copied, its fade
    // would travel left with the notes and dim everything ahead of the cursor.
    const fadePx = Math.ceil(RIGHT_FADE * devicePx);
    const stripPx = Math.max(fromPx, widthPx - movedPx - backPx - fadePx);
    const keptPx = stripPx - fromPx;
    // A standing page only ever turns, and a turn redraws it.
    if (reuseValid && movedPx >= 0 && (!pagedScroll || movedPx === 0) && keptPx >= Math.max(REUSE_MIN_STATIC_PX, Math.ceil(reach * devicePx))) {
      const toWorld = (px: number) => px / devicePx - contentLeft + scrollX;
      if (movedPx > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(fromPx, 0, keptPx, heightPx);
        ctx.clip();
        ctx.globalCompositeOperation = "copy";
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(target, fromPx + movedPx, 0, keptPx, heightPx, fromPx, 0, keptPx, heightPx);
        ctx.restore();
      }
      const strips: [number, number][] = movedPx > 0 ? [[0, fromPx], [stripPx, widthPx]] : [[0, fromPx]];
      for (const [x0, x1] of strips) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(x0, 0, x1 - x0, heightPx);
        ctx.clip();
        drawBoard(
          x0 === 0 ? viewL : Math.max(viewL, toWorld(x0) - reach),
          x1 === widthPx ? viewR : Math.min(viewR, toWorld(x1) + reach),
          x0 === 0,
        );
        ctx.restore();
      }
      reused = true;
    }
    reuseAheadPx = aheadPx;
    reuseValid = true;
  } else {
    reuseValid = false;
  }
  reuseScrollPx = scrollPx;
  reuseViewRight = viewR;
  if (!reused) drawBoard(viewL, viewR, true);

  // ── Notify main thread when cursor enters/leaves a rest beat ────────────
  if (isPlaying && countInRemaining === 0) {
    // Beats follow each other without gaps or overlap, so the cursor is in the
    // last one that starts at or before it — if it hasn't ended yet.
    let lo = 0, hi = renderBeats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xMap.xs[mid] <= wrappedCursor) lo = mid + 1; else hi = mid;
    }
    const under = lo > 0 ? renderBeats[lo - 1] : undefined;
    const restActive = !!under && under.isRest && wrappedCursor < xMap.xs[lo];
    if (restActive !== lastRestActive) {
      lastRestActive = restActive;
      self.postMessage({ type: 'REST_ACTIVE', isRest: restActive });
    }
  } else if (lastRestActive) {
    lastRestActive = false;
    self.postMessage({ type: 'REST_ACTIVE', isRest: false });
  }
}

function render(frameStamp?: number) {
  rafId = requestAnimationFrame(render);
  const stamped = frameStamp !== undefined && Number.isFinite(frameStamp);
  const running = isPlaying && isVisible && countInRemaining === 0;
  const perfStart = perfOn ? performance.now() : 0;
  if (perfOn) {
    perf.frames++;
    if (stamped) {
      if (running && perf.wasRunning && perf.lastStamp > 0) {
        const gap = frameStamp - perf.lastStamp;
        if (gap > perf.frameGapMax) perf.frameGapMax = gap;
        if (gap > PERF_GAP_MS) perf.gaps++;
        else if (gap > PERF_HITCH_MS) perf.hitches++;
      }
      perf.lastStamp = frameStamp;
      perf.wasRunning = running;
    }
    reportPerf(perfStart);
  }
  if (stamped && running) {
    if (lite) {
      // Every other frame of a 60 Hz screen, every fourth of a 120 Hz one.
      if (frameStamp - lastLitePaintStamp < LITE_FRAME_MS - LITE_FRAME_SLACK_MS) return;
      lastLitePaintStamp = frameStamp;
    } else if (observeFrame(framePace, frameStamp)) {
      // The frames aren't keeping up: let whoever owns the board decide (a
      // phone goes lite; a desktop leaves it alone).
      self.postMessage({ type: 'SLOW_FRAMES' });
    }
  } else if (!running) {
    resetFramePace(framePace);
    lastLitePaintStamp = Number.NEGATIVE_INFINITY;
  }
  try {
    paintFrame(frameStamp);
    if (perfOn) {
      const cost = performance.now() - perfStart;
      perf.painted++;
      perf.paintMs += cost;
      if (cost > perf.paintMax) perf.paintMax = cost;
      if (pageTurn !== null) {
        perf.turnFrames++;
        if (cost > perf.turnPaintMax) perf.turnPaintMax = cost;
      }
    }
  } catch (err) {
    // A frame that threw between save and restore leaves its clip, transform and
    // state stack behind, and every later frame would draw under them. Drop them
    // and repaint next frame; the error still surfaces.
    ctx?.reset?.();
    needsRedraw = true;
    reuseValid = false;
    throw err;
  }
}

/** Puts up the Early/Late label of every timing in `next` the board hasn't
 *  shown yet — `next` being all the timings, or only the ones that changed. */
function labelNewTimings(next: Record<string, NoteTiming>) {
  if (!timingHints) return;
  const now = Date.now();
  // Compared by value: every message arrives as freshly cloned objects.
  // A note hit again in a later pass with a new timing gets a new label.
  for (const key of Object.keys(next)) {
    const t = next[key];
    const prev = noteTimings[key];
    if (!t.hint) continue;
    if (prev && prev.hint === t.hint && prev.offsetBeats === t.offsetBeats) continue;
    // Already put up when the hit streamed in.
    if (isLiveTiming(liveFills.byKey.get(key), t)) continue;
    timingLabels.set(key, { kind: t.hint, at: now });
  }
}

// ── Message handler ───────────────────────────────────────────────────────────
self.onmessage = (e: MessageEvent) => {
  const msg = e.data as { type: string;[k: string]: any };
  needsRedraw = true; // any incoming message requires at least one repaint
  if (!REUSE_SAFE_MESSAGES.has(msg.type)) reuseValid = false;

  switch (msg.type) {
    case 'INIT': {
      canvas = msg.canvas as OffscreenCanvas;
      dpr = msg.dpr ?? 1;
      W = msg.width ?? 0;
      H = msg.height ?? 256;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      vscale = H > 0 ? H / BASE_H : 1;
      ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
      ctx.setTransform(dpr * vscale, 0, 0, dpr * vscale, 0, 0);
      // The GPU dropped the context and gave it back blank: repaint even while
      // paused, and rebuild the cached bitmaps, which may have been lost with it.
      canvas.addEventListener?.('contextrestored', () => {
        chordTagSprites.clear();
        clearShapes();
        sparkHalos.clear();
        needsRedraw = true;
        reuseValid = false;
      });
      relayout();
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(render);
      break;
    }
    case 'RESIZE': {
      dpr = msg.dpr ?? dpr;
      W = msg.width;
      H = msg.height;
      vscale = H > 0 ? H / BASE_H : 1;
      if (canvas) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        ctx.setTransform(dpr * vscale, 0, 0, dpr * vscale, 0, 0);
      }
      relayout();
      break;
    }
    case 'DATA': {
      renderBeats = msg.renderBeats;
      pmRuns = palmMuteRuns(renderBeats);
      measureEndXs = msg.measureEndXs;
      totalBeats = msg.totalBeats;
      hasAccentedNotes = msg.hasAccentedNotes;
      hasDynamics = msg.hasDynamics;
      timeSigMarkers = msg.timeSigMarkers ?? [];
      beatCounts = beatCountLabels(renderBeats, measureEndXs, timeSigMarkers);
      beatTickBeats = beatTickPositions(measureEndXs, timeSigMarkers);
      tupletGroups = msg.tupletGroups ?? [];
      tempoMap = msg.tempoMap ?? [];
      pausedCursorPos = 0;
      pausedScrollX = 0;
      glide = null;
      loopStartBeat = null;
      loopEndBeat   = null;
      relayout();
      resetFrozenNoteState(visual);
      recomputeLoopSeconds();
      break;
    }
    case 'PLAYBACK': {
      isPlaying = msg.isPlaying;
      startWallMs = msg.startWallMs;
      bpm = msg.bpm;
      countInRemaining = msg.countInRemaining;
      audioStartSec = msg.audioStartSec ?? null;
      if (!isPlaying) { resetAudioClock(audioClock); clockFromTicks = false; livePitch = null; perf.lastTickAt = 0; }
      if (isPlaying) { hoverStartX = null; glide = null; } // clear hover when playback starts
      recomputeLoopSeconds();
      break;
    }
    case 'HOVER': {
      hoverStartX = msg.startX ?? null;
      break;
    }
    case 'SELECTION': {
      selection = msg.selection ?? null;
      break;
    }
    case 'LOOP_RANGE': {
      loopStartBeat = msg.startBeat ?? null;
      loopEndBeat   = msg.endBeat   ?? null;
      break;
    }
    case 'PLAY_UNTIL': {
      playUntilBeat = typeof msg.beat === 'number' && Number.isFinite(msg.beat) ? msg.beat : null;
      needsRedraw = true;
      break;
    }
    case 'TICK': {
      if (!clockFromTicks) { resetAudioClock(audioClock); clockFromTicks = true; }
      const tickAt = performance.now();
      const offsetBefore = audioClock.offset;
      observeAudioClock(audioClock, msg.audioCurrentSec, tickAt);
      if (perfOn) {
        if (perf.lastTickAt > 0 && tickAt - perf.lastTickAt > perf.tickGapMax) perf.tickGapMax = tickAt - perf.lastTickAt;
        perf.lastTickAt = tickAt;
        const offsetAfter = audioClock.offset;
        if (offsetBefore !== null && offsetAfter !== null && offsetAfter < offsetBefore - PERF_SLIP_SEC) {
          const slipMs = (offsetBefore - offsetAfter) * 1000;
          perf.slips++;
          perf.slipMs += slipMs;
          if (slipMs > perf.slipMax) perf.slipMax = slipMs;
        }
      }
      livePitch = msg.pitch ?? null;
      break;
    }
    case 'FILL_STEPS': {
      const steps = msg.steps as FillStep[];
      const wallMs = performance.now();
      if (!clockFromTicks) for (const step of steps) observeAudioClock(audioClock, step.audioSec, wallMs);
      const now = Date.now();
      const hits = addFillSteps(liveFills, steps, liveFillTile, now, audioClockNow(audioClock, wallMs));
      // The hit's Early/Late label goes up with the hit, not a flush later.
      if (timingHints) {
        for (const hit of hits) {
          if (hit.timing?.hint) timingLabels.set(hit.noteKey, { kind: hit.timing.hint, at: now });
        }
      }
      needsRedraw = true;
      break;
    }
    case 'FILL_RESET': {
      clearLiveFills(liveFills);
      needsRedraw = true;
      break;
    }
    case 'HIT_NOTES': {
      applyHitNotes(visual, msg.hitNotes as Record<string, boolean>, Date.now(), lastFinishedTile);
      break;
    }
    case 'HIT_NOTES_PATCH': {
      applyHitPatch(visual, msg.hitNotes as Record<string, boolean | number>, Date.now());
      break;
    }
    case 'NOTE_TIMINGS': {
      const next = msg.noteTimings as typeof noteTimings;
      labelNewTimings(next);
      noteTimings = next;
      break;
    }
    case 'NOTE_TIMINGS_PATCH': {
      const patch = msg.noteTimings as typeof noteTimings;
      labelNewTimings(patch);
      for (const key of Object.keys(patch)) noteTimings[key] = patch[key];
      break;
    }
    case 'MISSED_NOTES': {
      applyMissedNotes(visual, msg.missedNotes as Record<string, boolean>, lastFinishedTile);
      needsRedraw = true;
      break;
    }
    case 'MISSED_NOTES_PATCH': {
      applyMissedPatch(visual, msg.missedNotes as Record<string, boolean>);
      needsRedraw = true;
      break;
    }
    case 'HIDE_NOTES': {
      hideNotes = msg.hideNotes;
      break;
    }
    case 'TUNING': {
      tuningStrings = (msg.strings as TuningStringInfo[]) ?? [];
      break;
    }
    case 'LEARN': {
      const target = msg.target as { noteKeys: string[]; beatStart: number; beatEnd: number } | null;
      reducedMotion = !!msg.reducedMotion;
      learnTarget = target
        ? { keys: new Set(target.noteKeys), beatStart: target.beatStart, beatEnd: target.beatEnd, since: Date.now() }
        : null;
      break;
    }
    case 'SCROLL': {
      if (msg.smooth && !isPlaying && !learnIsCalm()) {
        // From wherever the view is right now, so a seek mid-glide carries on from there.
        glide = { fromCursor: pausedCursorPos, fromScroll: pausedScrollX, toCursor: msg.cursorPos, toScroll: msg.scrollX, start: Date.now() };
      } else {
        glide = null;
        pausedScrollX = msg.scrollX;
        pausedCursorPos = msg.cursorPos;
      }
      break;
    }
    case 'ZOOM': {
      const next = msg.zoom ?? 1;
      if (next !== zoom && next > 0) {
        zoom = next;
        relayout();
      }
      break;
    }
    case 'STYLE': {
      // Every user-facing tablature look setting arrives here as one patch.
      // Paused frames are skipped unless something changed, so flag a redraw —
      // otherwise a new setting wouldn't appear until playback resumed.
      if (msg.pillHeight !== undefined) BLOCK_H = msg.pillHeight;
      if (msg.pillCorner !== undefined) BLOCK_CORNER = msg.pillCorner;
      if (msg.noteTails !== undefined) noteTails = msg.noteTails;
      if (msg.fretFontScale !== undefined) fretFontScale = msg.fretFontScale;
      if (msg.hitFill !== undefined) hitFill = msg.hitFill;
      if (msg.hitGlow !== undefined) hitGlow = msg.hitGlow;
      if (msg.background !== undefined) bgColor = msg.background;
      if (msg.stringSpacing !== undefined) STRING_SPACING = msg.stringSpacing;
      if (msg.flipStrings !== undefined) flipStrings = msg.flipStrings;
      if (msg.stringCount !== undefined && msg.stringCount !== stringCount) {
        stringCount = msg.stringCount;
      }
      if (msg.rightToLeft !== undefined) rightToLeft = msg.rightToLeft;
      if (msg.pagedScroll !== undefined) pagedScroll = msg.pagedScroll;
      if (msg.pageReadAhead !== undefined) pageReadAhead = msg.pageReadAhead;
      if (msg.fretText !== undefined) fretTextColor = msg.fretText;
      if (msg.ink !== undefined) {
        inkColor = msg.ink;
        // Cached string rather than a per-draw call — the rhythm lane paints it
        // dozens of times per frame.
        RHYTHM_COLOR = withAlpha(inkColor, 0.6);
        PICK_COLOR = withAlpha(inkColor, 0.65);
      }
      if (msg.showRhythmLane !== undefined) showRhythmLane = msg.showRhythmLane;
      if (msg.showChordNames !== undefined) showChordNames = msg.showChordNames;
      if (msg.showMeasureLines !== undefined) showMeasureLines = msg.showMeasureLines;
      if (msg.showCounting !== undefined) showCounting = msg.showCounting;
      if (msg.showTechniqueLabels !== undefined) showTechniqueLabels = msg.showTechniqueLabels;
      if (msg.hitAnimations !== undefined) hitAnimations = msg.hitAnimations;
      if (msg.reportCursor !== undefined) reportCursor = msg.reportCursor;
      if (msg.seeThrough !== undefined && msg.seeThrough !== seeThrough) {
        seeThrough = msg.seeThrough;
        // Reserve a separate line below the beams on the shorter stage board.
        RHY_HEAD_Y = seeThrough ? 25 : STAFF_TOP - 31;
        CHORD_FONT = seeThrough ? "700 15px Inter, sans-serif" : "700 20px Inter, sans-serif";
        chordTagWidths.clear();
        chordTagSprites.clear();
      }
      if (msg.lite !== undefined && msg.lite !== lite) {
        lite = msg.lite;
        resetFramePace(framePace);
      }
      if (msg.timingHints !== undefined) {
        timingHints = msg.timingHints;
        if (!timingHints) timingLabels.clear();
      }
      // The pill size sets how much room a fast run needs.
      if (msg.pillHeight !== undefined || msg.fretFontScale !== undefined) relayout();
      needsRedraw = true;
      break;
    }
    case 'SHOW_REST_WARNING': {
      showRestWarning = msg.show;
      break;
    }
    case 'RESET': {
      pausedScrollX = 0;
      pausedCursorPos = 0;
      glide = null;
      showRestWarning = false;
      // Clears hitNotes too (not just missedNotes) — leaving old hits behind
      // made previously-played notes stay lit green after a restart, even
      // though the score/game state had already been reset back to zero.
      resetNoteHitVisualState(visual);
      clearLiveFills(liveFills);
      noteTimings = {};
      timingLabels.clear();
      bendGauges.clear();
      noteTuners.clear();
      livePitch = null;
      // loop range is intentionally NOT cleared here so it survives loop restarts
      break;
    }
    case 'PERF': {
      perfOn = !!msg.on;
      perf.since = 0;
      perf.lastStamp = 0;
      perf.lastTickAt = 0;
      break;
    }
    case 'VISIBLE': {
      isVisible = msg.visible !== false;
      break;
    }
    case 'STOP': {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      break;
    }
  }
};
