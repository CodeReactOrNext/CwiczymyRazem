import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import type { FillFeed } from "feature/exercisePlan/views/PracticeSession/utils/fillFeed";
import { fillFeedEnd, readFillSteps } from "feature/exercisePlan/views/PracticeSession/utils/fillFeed";
import type { LearnFocus } from "feature/exercisePlan/views/PracticeSession/utils/learnSteps";
import type { LivePitch } from "feature/exercisePlan/views/PracticeSession/utils/pitchScoring";
import type { TabNotePoint } from "feature/exercisePlan/views/PracticeSession/utils/tabNoteLocator";
import type { NoteTiming } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { isAudioDebugOn, logAudioDebug } from "utils/audio/audioDebugLog";

import type { MarkUpdate } from "./noteMarkPatch";
import { diffMarks } from "./noteMarkPatch";
import { boardOffsetX, boardSpan, scrollAfterDrag } from "./tablatureDirection";
import { pagedScrollX, pageStarts } from "./tabPaging";
import { baseBeatWidth, beatToX, buildBeatXMap, DEFAULT_PILL_METRICS, xToBeat } from "./tabSpacing";
import type { TablatureRenderData } from "./useTablatureRenderData";

const REST_VOLUME_THRESHOLD = 0.05;

/**
 * World-space design height of the tablature drawing. The worker scales its
 * whole render by containerHeight / TAB_BASE_HEIGHT, so stretching the viewer
 * enlarges the notation. Keep in sync with BASE_H in TablatureViewer.worker.ts.
 */
export const TAB_BASE_HEIGHT = 300;

/**
 * Width (world px) of the pinned left tuning gutter. Content is inset by this
 * much whenever tuning labels are shown, so screen→beat mapping (seek/hover)
 * must subtract it. Keep in sync with GUTTER_W in TablatureViewer.worker.ts.
 */
export const TAB_GUTTER_W = 36;

/** How far in from the board's left edge a long note is aimed at once its start has gone (CSS px)… */
const AIM_MARGIN_PX = 24;
/** …and how far back from the end of its tail (world px), while the tail is on the board. */
const AIM_TAIL_PX = 30;

/** One string's entry in the left tuning gutter (string 1 = high e … 6 = low E).
 *  Which strings light up is decided live by the worker from the playback cursor
 *  (the strings about to be played), so no static "used" flag is carried here. */
export interface TuningGutterString {
  string: number;
  /** Tuned note name for this string, e.g. "E", "D", "Eb". */
  label: string;
  /** String colour (matches the fret-pill palette). */
  color: string;
}

interface WorkerBridgeOptions {
  canvasRef:       { current: HTMLCanvasElement | null };
  containerRef?:   { current: HTMLElement | null };
  containerSize:   { width: number; height: number };
  renderData:      TablatureRenderData;
  isPlaying:       boolean;
  startTime:       number | null;
  audioStartTime:  number | null | undefined;
  bpm:             number;
  countInRemaining: number;
  hitNotes:        Record<string, boolean | number>;
  missedNotes:     Record<string, boolean>;
  noteTimings:     Record<string, NoteTiming>;
  /** The note under the cursor's live pitch — rides along with every TICK. */
  livePitchRef?:    MutableRefObject<LivePitch | null>;
  /** Hits and holds straight from the matching loop, sent on every frame. */
  fillFeedRef?:     MutableRefObject<FillFeed> | null;
  hideNotes:       boolean;
  hideDynamicsLane: boolean;
  measures:        TablatureMeasure[] | undefined;
  resetKey:        number | undefined;
  audioContext:    AudioContext | null | undefined;
  volumeRef:       MutableRefObject<number> | undefined;
  onSeek?:         (beatPosition: number) => void;
  loopStartBeat?:  number | null;
  loopEndBeat?:    number | null;
  /** Beats after the start (counted across passes) past which nothing is drawn. */
  playUntilBeat?:  number | null;
  zoom?:           number;
  /** Left-gutter tuning legend; when non-empty the worker insets the content by TAB_GUTTER_W. */
  tuningStrings?:  TuningGutterString[];
  /** Editor selection to mark on the board. Pass a stable object — every new identity posts a message. */
  selection?:      TablatureSelection | null;
  /** Visual settings patch forwarded to the worker's STYLE message. Omit to keep its defaults. */
  style?:          TablatureStylePatch;
  /**
   * An opaque full-screen surface is covering the board.
   *
   * Playback is untouched — the worker only ever draws — but there is no point
   * clocking it, and no point in it painting. Both stop until the board is
   * visible again, at which point the next tick puts the cursor back where the
   * audio clock says it should be.
   */
  obscured?:       boolean;
  /**
   * The board is turned a quarter clockwise (see `QUARTER_TURN_STYLE`): pointer positions arrive
   * along y, and the board's box is measured top to bottom.
   */
  quarterTurned?:  boolean;
  /**
   * The beat learn mode is waiting for the player to play. The board marks its
   * notes as the ones to play and lights the beat; null leaves the board as it is.
   * Pass a stable object — every new identity posts a message.
   */
  learnFocus?:     LearnFocus | null;
  /**
   * The most canvas pixels per CSS pixel the board is drawn at. Omit for the
   * screen's own ratio; a phone caps it (PHONE_MAX_DPR, LITE_MAX_DPR), since
   * the board's cost grows with the square of it.
   */
  maxDpr?:         number;
  /** Called once if the board can't hold the screen's frame rate while playing. */
  onSlowFrames?:   () => void;
  /** Where the cursor stands, in CSS px from the canvas's left edge, and the board's scale
   *  (a note's world y × scale = its CSS px from the top). Only with STYLE.reportCursor. */
  onCursor?:       (x: number, scale: number) => void;
  /** Ask the worker for its frame readout once a second (the ?tabperf=1 overlay). */
  perf?:           boolean;
}

/** What the worker reports about its last second of frames — see TabPerfOverlay. */
export interface TabPerfStats {
  /** Animation frames the screen offered the worker. */
  screenFps: number;
  /** Frames it painted (the lite board skips some on purpose). */
  paintFps: number;
  /** What a paint cost the worker's own thread, on average and at worst. */
  paintAvgMs: number;
  paintMaxMs: number;
  /** The canvas in its own pixels, and the pixel ratio it is drawn at. */
  width: number;
  height: number;
  dpr: number;
  lite: boolean;
  /** The tab was playing (past the count-in, uncovered) when the second ended. */
  running: boolean;
  /** The standing board, as opposed to the scrolling one. */
  paged: boolean;
  /** Between two frames while the tab ran: the longest wait, how many were long
   *  enough to see (over 45 ms), and how many over 250 ms — a board that stood still. */
  frameGapMaxMs: number;
  hitches: number;
  gaps: number;
  /** Times the audio clock fell back under the cursor, by how much in all and at worst. */
  slips: number;
  slipMs: number;
  slipMaxMs: number;
  /** The longest wait for the page's reading of the audio clock (due every ~33 ms). */
  tickGapMaxMs: number;
  /** Paints made while a page turned, and the dearest of them. */
  turnFrames: number;
  turnPaintMaxMs: number;
}

/** The canvas's pixel ratio: the screen's, up to `maxDpr`. */
export function boardPixelRatio(screenDpr: number | undefined, maxDpr?: number): number {
  const dpr = screenDpr && screenDpr > 0 ? screenDpr : 1;
  return maxDpr !== undefined && maxDpr > 0 ? Math.min(dpr, maxDpr) : dpr;
}

/**
 * A highlight drawn on the board to mirror what an editor has selected: the
 * beat span (in quarter notes from the start) and the strings it covers
 * (1 = high e … 6 = low E).
 */
export interface TablatureSelection {
  startBeat: number;
  endBeat: number;
  startString: number;
  endString: number;
}

/** The look settings the worker accepts. Mirrors the STYLE message payload. */
export interface TablatureStylePatch {
  pillHeight?: number;
  pillCorner?: number;
  /** Draw notes as a head + thin sustain tail instead of one solid bar. */
  noteTails?: boolean;
  fretFontScale?: number;
  hitFill?: string;
  hitGlow?: string;
  background?: string;
  /** Colour for everything drawn on the board; inverts on light backgrounds. */
  ink?: string;
  /** Vertical gap between strings, in world px. */
  stringSpacing?: number;
  /** Draw the staff upside down — low E on the top line. */
  flipStrings?: boolean;
  /** Lines on the staff — 4 for a bass tab. stringSpacing is then the spread-out gap (staffLineSpacing). */
  stringCount?: number;
  /** Mirror the board so the music runs right to left. */
  rightToLeft?: boolean;
  /** Hold the board still a page at a time while the cursor crosses it. */
  pagedScroll?: boolean;
  /** Turn the standing board a bar early — see `readAhead` in tabPaging.ts. */
  pageReadAhead?: boolean;
  /** Fret-number colour, or "auto" to pick per pill from its brightness. */
  fretText?: string;
  showRhythmLane?: boolean;
  showChordNames?: boolean;
  showMeasureLines?: boolean;
  showCounting?: boolean;
  showTechniqueLabels?: boolean;
  hitAnimations?: boolean;
  timingHints?: boolean;
  /** The lite board — see `lite` in TablatureViewer.worker.ts. Leave it to liteTablatureStyle. */
  lite?: boolean;
  /** Have the worker post where its cursor stands — see `reportCursor` in TablatureViewer.worker.ts. */
  reportCursor?: boolean;
  /** The board lies on its parent's surface, not its own colour — see `seeThrough` in TablatureViewer.worker.ts. */
  seeThrough?: boolean;
}

/** The marks the worker holds, as last sent to it; null where that isn't known. */
interface SentMarks {
  hits: Record<string, boolean | number> | null;
  missed: Record<string, boolean> | null;
  timings: Record<string, NoteTiming> | null;
}
const NOTHING_SENT: SentMarks = { hits: null, missed: null, timings: null };

/** RESET wipes the worker's marks, so what was sent no longer says what it holds. */
function postReset(worker: Worker | null, sent: { current: SentMarks }) {
  worker?.postMessage({ type: 'RESET' });
  sent.current = { ...NOTHING_SENT };
}

/** A whole map under `type`, or only what changed under its _PATCH form. */
function postMarks<T>(worker: Worker | null, type: 'HIT_NOTES' | 'MISSED_NOTES' | 'NOTE_TIMINGS', field: string, update: MarkUpdate<T> | null) {
  if (!update) return;
  worker?.postMessage({ type: update.kind === "full" ? type : `${type}_PATCH`, [field]: update.marks });
}

export function useTablatureWorkerBridge({
  canvasRef, containerRef, containerSize, renderData,
  isPlaying, startTime, audioStartTime, bpm, countInRemaining,
  hitNotes, missedNotes, noteTimings, livePitchRef, fillFeedRef = null, hideNotes, hideDynamicsLane,
  measures, resetKey, audioContext, volumeRef, onSeek,
  loopStartBeat, loopEndBeat, playUntilBeat = null, zoom = 1, tuningStrings, style, selection,
  obscured = false, quarterTurned = false, learnFocus = null, maxDpr, onSlowFrames, onCursor, perf = false,
}: WorkerBridgeOptions) {
  const workerRef           = useRef<Worker | null>(null);
  const transferredRef      = useRef(false);
  const prevStartTimeRef    = useRef<number | null>(startTime);
  const isDraggingRef       = useRef(false);
  const dragStartXRef       = useRef(0);
  const mouseDownXRef       = useRef(0);
  const mouseDownTimeRef    = useRef(0);
  const initScrollXRef      = useRef(0);
  const pausedScrollRef     = useRef({ scrollX: 0, cursorPos: 0 });
  const lastHoverMeasureRef = useRef<number>(-1);

  const [isRestActive,    setIsRestActive]    = useState(false);
  const [showRestWarning, setShowRestWarning] = useState(false);
  const [perfStats,       setPerfStats]       = useState<TabPerfStats | null>(null);

  // Display scale mirroring the worker's vscale — converts CSS px ↔ world px.
  const vscale = containerSize.height > 0 ? containerSize.height / TAB_BASE_HEIGHT : 1;
  // World-px the content is inset by when the tuning gutter is shown — the
  // screen→beat mapping below must subtract it to match the worker.
  const gutterW = tuningStrings && tuningStrings.length > 0 ? TAB_GUTTER_W : 0;

  // Where each beat sits on the board — built from the same inputs the worker
  // builds its own copy from (board width, zoom, pill size), so a click lands on
  // the beat that is drawn there. A STYLE patch without pill sizes leaves the
  // worker's last ones, so callers pass them every time (as the session does).
  const pillHeight    = style?.pillHeight    ?? DEFAULT_PILL_METRICS.pillHeight;
  const fretFontScale = style?.fretFontScale ?? DEFAULT_PILL_METRICS.fretFontScale;
  const xMap = useMemo(
    () => buildBeatXMap(renderData.renderBeats, renderData.totalBeats, baseBeatWidth(containerSize.width) * zoom, { pillHeight, fretFontScale }),
    [renderData, containerSize.width, zoom, pillHeight, fretFontScale],
  );
  const prevXMapRef = useRef(xMap);

  // The marks the worker holds, as last sent — only what differs from them is
  // sent next (noteMarkPatch.ts). Null: nothing known, the next send is whole.
  const sentMarksRef = useRef<SentMarks>({ ...NOTHING_SENT });
  // The latest callback, for a worker that outlives any one render.
  const onSlowFramesRef = useRef(onSlowFrames);
  const onCursorRef = useRef(onCursor);
  useEffect(() => {
    onSlowFramesRef.current = onSlowFrames;
    onCursorRef.current = onCursor;
  });

  // Worker lifecycle
  useEffect(() => {
    const worker = new Worker(new URL('./TablatureViewer.worker.ts', import.meta.url));
    workerRef.current      = worker;
    transferredRef.current = false;
    // A new worker holds no marks: the effects below send it everything.
    sentMarksRef.current   = { ...NOTHING_SENT };
    worker.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'REST_ACTIVE') setIsRestActive(e.data.isRest);
      else if (e.data?.type === 'SLOW_FRAMES') onSlowFramesRef.current?.();
      else if (e.data?.type === 'CURSOR') onCursorRef.current?.(e.data.x, e.data.scale);
      else if (e.data?.type === 'PERF_STATS') {
        setPerfStats(e.data.stats as TabPerfStats);
        // The dev recorder keeps every second of it (utils/audio/audioDebugLog.ts).
        logAudioDebug({ k: "board", ...(e.data.stats as TabPerfStats) });
      }
    };
    return () => { worker.postMessage({ type: 'STOP' }); worker.terminate(); };
  }, []);

  // Canvas transfer (runs once on first valid container size)
  useEffect(() => {
    if (!canvasRef.current || !workerRef.current || transferredRef.current || containerSize.width === 0) return;
    const htmlCanvas = canvasRef.current;
    const dpr = boardPixelRatio(window.devicePixelRatio, maxDpr);
    htmlCanvas.width  = containerSize.width  * dpr;
    htmlCanvas.height = containerSize.height * dpr;
    const offscreen = htmlCanvas.transferControlToOffscreen();
    workerRef.current.postMessage(
      { type: 'INIT', canvas: offscreen, dpr, width: containerSize.width, height: containerSize.height },
      [offscreen],
    );
    transferredRef.current = true;
  // canvasRef is a stable ref object — omitted intentionally; a changed maxDpr
  // reaches a board already handed over through the resize below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerSize]);

  // Resize — also how a board picks up a new pixel ratio (going lite mid-session).
  useEffect(() => {
    if (!transferredRef.current || containerSize.width === 0) return;
    workerRef.current?.postMessage({ type: 'RESIZE', width: containerSize.width, height: containerSize.height, dpr: boardPixelRatio(window.devicePixelRatio, maxDpr) });
  }, [containerSize, maxDpr]);

  // Render data + reset cursor
  useEffect(() => {
    const { renderBeats, measureEndXs, totalBeats, timeSigMarkers, tupletGroups, tempoMap, hasAccentedNotes, hasDynamics } = renderData;
    workerRef.current?.postMessage({
      type: 'DATA', renderBeats, measureEndXs, totalBeats, timeSigMarkers, tupletGroups, tempoMap,
      hasAccentedNotes: hideDynamicsLane ? false : hasAccentedNotes,
      hasDynamics:      hideDynamicsLane ? false : hasDynamics,
    });
    postReset(workerRef.current, sentMarksRef);
  }, [renderData, hideDynamicsLane]);

  // Playback state
  useEffect(() => {
    workerRef.current?.postMessage({
      type: 'PLAYBACK', isPlaying, bpm, countInRemaining,
      startWallMs:   isPlaying ? startTime     : null,
      audioStartSec: isPlaying ? (audioStartTime ?? null) : null,
    });
  }, [isPlaying, startTime, audioStartTime, bpm, countInRemaining]);

  // The dev recorder asks for the readout too, overlay or not.
  useEffect(() => { workerRef.current?.postMessage({ type: 'PERF', on: perf || isAudioDebugOn() }); }, [perf]);

  // Tell the worker whether anyone can see it. A covered board keeps its state
  // and its clock; it just stops painting frames into a canvas nobody is looking at.
  useEffect(() => {
    workerRef.current?.postMessage({ type: 'VISIBLE', visible: !obscured });
  }, [obscured]);

  // Audio-clock tick at ~30fps so the worker can interpolate smooth cursor position
  useEffect(() => {
    if (!isPlaying || !audioContext || countInRemaining > 0 || obscured) return;
    let rafId: number;
    let lastTick = 0;
    const tick = (ts: number) => {
      if (ts - lastTick >= 33) {
        workerRef.current?.postMessage({ type: 'TICK', audioCurrentSec: audioContext.currentTime, pitch: livePitchRef?.current ?? null });
        lastTick = ts;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, audioContext, countInRemaining, obscured, livePitchRef]);

  // What the matching loop judged since the last frame, every frame — the
  // fill is drawn from these steps rather than from React's copy of the hits,
  // which lags a flush behind (see liveNoteFills.ts). A covered board skips
  // them; once uncovered it picks up from the steps arriving then.
  useEffect(() => {
    if (!isPlaying || !fillFeedRef || obscured) return undefined;
    const feed = fillFeedRef.current;
    let next = fillFeedEnd(feed);
    let rafId: number;
    const pump = () => {
      const read = readFillSteps(feed, next);
      next = read.next;
      if (read.steps.length > 0) workerRef.current?.postMessage({ type: 'FILL_STEPS', steps: read.steps });
      rafId = requestAnimationFrame(pump);
    };
    rafId = requestAnimationFrame(pump);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fillFeedRef, obscured]);
  // Another feed (or none: learn mode, a hunt) — what the old one drew goes.
  useEffect(() => { workerRef.current?.postMessage({ type: 'FILL_RESET' }); }, [fillFeedRef]);

  // Clear rest state when stopped
  useEffect(() => {
    if (!isPlaying) { setIsRestActive(false); setShowRestWarning(false); }
  }, [isPlaying]);

  // Poll volume to decide whether to show rest warning overlay
  useEffect(() => {
    if (!isRestActive || !isPlaying || !volumeRef) { setShowRestWarning(false); return; }
    const id = setInterval(() => {
      setShowRestWarning((volumeRef.current ?? 0) > REST_VOLUME_THRESHOLD);
    }, 50);
    return () => clearInterval(id);
  }, [isRestActive, isPlaying, volumeRef]);

  useEffect(() => { workerRef.current?.postMessage({ type: 'SHOW_REST_WARNING', show: showRestWarning }); }, [showRestWarning]);
  useEffect(() => {
    postMarks(workerRef.current, 'HIT_NOTES', 'hitNotes', diffMarks(sentMarksRef.current.hits, hitNotes));
    sentMarksRef.current.hits = hitNotes;
  }, [hitNotes]);
  useEffect(() => {
    postMarks(workerRef.current, 'MISSED_NOTES', 'missedNotes', diffMarks(sentMarksRef.current.missed, missedNotes));
    sentMarksRef.current.missed = missedNotes;
  }, [missedNotes]);
  useEffect(() => {
    postMarks(workerRef.current, 'NOTE_TIMINGS', 'noteTimings', diffMarks(sentMarksRef.current.timings, noteTimings));
    sentMarksRef.current.timings = noteTimings;
  }, [noteTimings]);
  useEffect(() => { workerRef.current?.postMessage({ type: 'HIDE_NOTES',   hideNotes });  }, [hideNotes]);
  useEffect(() => { workerRef.current?.postMessage({ type: 'TUNING', strings: tuningStrings ?? [] }); }, [tuningStrings]);
  useEffect(() => { workerRef.current?.postMessage({ type: 'SELECTION', selection: selection ?? null }); }, [selection]);
  // The worker animates the target itself; it only needs to know whether the
  // player asked their system for less motion (a worker cannot ask).
  useEffect(() => {
    workerRef.current?.postMessage({
      type: 'LEARN',
      target: learnFocus,
      reducedMotion: typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    });
  }, [learnFocus]);
  useEffect(() => {
    if (!style) return;
    workerRef.current?.postMessage({ type: 'STYLE', ...style });
  }, [style]);
  useEffect(() => {
    workerRef.current?.postMessage({
      type: 'LOOP_RANGE',
      startBeat: loopStartBeat ?? null,
      endBeat:   loopEndBeat   ?? null,
    });
  }, [loopStartBeat, loopEndBeat]);
  useEffect(() => { workerRef.current?.postMessage({ type: 'PLAY_UNTIL', beat: playUntilBeat }); }, [playUntilBeat]);
  useEffect(() => { workerRef.current?.postMessage({ type: 'ZOOM', zoom }); }, [zoom]);
  // Keep the main-thread scrub anchor (base for drag/seek) on the same beats the
  // worker carries its own paused view over to whenever the layout moves.
  useEffect(() => {
    const prev = prevXMapRef.current;
    prevXMapRef.current = xMap;
    if (prev === xMap) return;
    const carry = (x: number) => beatToX(xMap, xToBeat(prev, x));
    pausedScrollRef.current = {
      scrollX:   carry(pausedScrollRef.current.scrollX),
      cursorPos: carry(pausedScrollRef.current.cursorPos),
    };
  }, [xMap]);

  // Reset cursor when measures or resetKey changes
  useEffect(() => {
    postReset(workerRef.current, sentMarksRef);
    pausedScrollRef.current = { scrollX: 0, cursorPos: 0 };
  }, [measures, resetKey]);

  // Immediate reset when startTime goes null mid-playback (e.g. count-in restart on BPM change)
  useEffect(() => {
    const prev = prevStartTimeRef.current;
    prevStartTimeRef.current = startTime;
    if (prev !== null && startTime === null && isPlaying) {
      postReset(workerRef.current, sentMarksRef);
      pausedScrollRef.current = { scrollX: 0, cursorPos: 0 };
    }
  }, [startTime, isPlaying]);

  // Pointer coordinates arrive in page space, which the board's CSS mirror
  // does not touch — so every one of them is measured from the edge the music
  // starts at instead of unconditionally from the left.
  const rightToLeft = !!style?.rightToLeft;

  const handleDragStart = (clientX: number) => {
    if (isPlaying) return;
    isDraggingRef.current    = true;
    dragStartXRef.current    = clientX;
    mouseDownXRef.current    = clientX;
    mouseDownTimeRef.current = Date.now();
    initScrollXRef.current   = pausedScrollRef.current.scrollX;
    // Clear hover preview while dragging
    if (lastHoverMeasureRef.current !== -1) {
      lastHoverMeasureRef.current = -1;
      workerRef.current?.postMessage({ type: 'HOVER', startX: null });
    }
  };
  const handleDragMove = (clientX: number) => {
    if (!isDraggingRef.current) return;
    const newScrollX = scrollAfterDrag(initScrollXRef.current, (clientX - dragStartXRef.current) / vscale, rightToLeft);
    pausedScrollRef.current = { ...pausedScrollRef.current, scrollX: newScrollX };
    workerRef.current?.postMessage({ type: 'SCROLL', scrollX: newScrollX, cursorPos: pausedScrollRef.current.cursorPos });
  };
  const handleDragEnd = (clientX?: number) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;

    if (
      clientX !== undefined &&
      onSeek &&
      containerRef?.current &&
      Math.abs(clientX - mouseDownXRef.current) < 5 &&
      Date.now() - mouseDownTimeRef.current < 400
    ) {
      const rect = (canvasRef.current ?? containerRef.current).getBoundingClientRect();
      const worldX = boardOffsetX(clientX, boardSpan(rect, quarterTurned), rightToLeft) / vscale - gutterW + pausedScrollRef.current.scrollX;
      let beatPos = Math.max(0, xToBeat(xMap, worldX));

      // Snap to start of the measure that was clicked
      const ends = renderData.measureEndXs;
      if (ends.length > 0) {
        let measureStart = 0;
        for (let i = 0; i < ends.length; i++) {
          if (beatPos < ends[i]) break;
          measureStart = ends[i];
        }
        beatPos = measureStart;
      }

      const newCursorPos = beatToX(xMap, beatPos);
      const newScrollX   = Math.max(0, newCursorPos - containerSize.width / vscale / 4);
      pausedScrollRef.current = { scrollX: newScrollX, cursorPos: newCursorPos };
      workerRef.current?.postMessage({ type: 'SCROLL', scrollX: newScrollX, cursorPos: newCursorPos });
      // Clear hover preview after seek click
      lastHoverMeasureRef.current = -1;
      workerRef.current?.postMessage({ type: 'HOVER', startX: null });

      onSeek(beatPos);
    }
  };

  const handleHover = (clientX: number) => {
    if (isPlaying || isDraggingRef.current || !containerRef?.current || !onSeek) return;
    const rect = (canvasRef.current ?? containerRef.current).getBoundingClientRect();
    const worldX = boardOffsetX(clientX, boardSpan(rect, quarterTurned), rightToLeft) / vscale - gutterW + pausedScrollRef.current.scrollX;
    const beatPos = Math.max(0, xToBeat(xMap, worldX));

    // Find which measure start this position snaps to
    const ends = renderData.measureEndXs;
    let measureStart = 0;
    for (let i = 0; i < ends.length; i++) {
      if (beatPos < ends[i]) break;
      measureStart = ends[i];
    }

    // Only send message when hovered measure changes
    if (measureStart === lastHoverMeasureRef.current) return;
    lastHoverMeasureRef.current = measureStart;
    workerRef.current?.postMessage({ type: 'HOVER', startX: beatToX(xMap, measureStart) });
  };

  const handleHoverEnd = () => {
    if (lastHoverMeasureRef.current === -1) return;
    lastHoverMeasureRef.current = -1;
    workerRef.current?.postMessage({ type: 'HOVER', startX: null });
  };

  const resetSeek = () => {
    pausedScrollRef.current = { scrollX: 0, cursorPos: 0 };
    workerRef.current?.postMessage({ type: 'SCROLL', scrollX: 0, cursorPos: 0 });
    lastHoverMeasureRef.current = -1;
    workerRef.current?.postMessage({ type: 'HOVER', startX: null });
    onSeek?.(0);
  };

  // Seek the worker canvas position without going through the canvas click handler.
  // Called by TablatureSection when the minimap is clicked (to keep both in sync).
  // `smooth` glides there instead of jumping — how learn mode follows the lesson.
  const seekWorker = (beat: number, smooth = false) => {
    const newCursorPos = beatToX(xMap, beat);
    const newScrollX   = Math.max(0, newCursorPos - containerSize.width / vscale / 4);
    pausedScrollRef.current = { scrollX: newScrollX, cursorPos: newCursorPos };
    workerRef.current?.postMessage({ type: 'SCROLL', scrollX: newScrollX, cursorPos: newCursorPos, smooth });
    lastHoverMeasureRef.current = -1;
    workerRef.current?.postMessage({ type: 'HOVER', startX: null });
  };

  // Park the viewport so `beat` sits at the left edge, leaving the cursor where
  // it is. Used to mirror an external horizontal scrollbar (the tab editor's
  // grid) — seekWorker's "cursor at a quarter of the view" framing would fight
  // the scrolling instead of following it.
  //
  // `keepVisibleBeat` is nudged into view if the requested position would leave
  // it off-screen: the board fits fewer beats than the editor's grid, so the
  // cell being edited can sit outside the mirrored window.
  const scrollToBeat = (beat: number, keepVisibleBeat?: number | null) => {
    const viewW = containerSize.width / vscale;
    let target = beatToX(xMap, beat);

    if (keepVisibleBeat != null) {
      const keepX  = beatToX(xMap, keepVisibleBeat);
      const margin = Math.min(viewW / 4, xMap.beatWidth);
      if (keepX < target + margin) target = keepX - margin;
      else if (keepX > target + viewW - margin) target = keepX - viewW + margin;
    }

    const maxScrollX = Math.max(0, xMap.totalX - viewW);
    const newScrollX = Math.min(Math.max(0, target), maxScrollX);
    if (newScrollX === pausedScrollRef.current.scrollX) return;
    pausedScrollRef.current = { ...pausedScrollRef.current, scrollX: newScrollX };
    workerRef.current?.postMessage({ type: 'SCROLL', scrollX: newScrollX, cursorPos: pausedScrollRef.current.cursorPos });
  };

  /**
   * Where note `noteKey` is drawn `aheadSec` from now, in page px — or null
   * when it is off the board. What a game mode aims at: a boss's shot at a
   * missed note, led so it lands where the note will have scrolled to.
   *
   * A long note (a held chord) is judged once it is over, by when its start
   * has scrolled away: the point aimed at is its tail, or the part of it
   * still on the board — `along` its length, 0–1, handed back so the same
   * spot can be followed later (then it is placed even off the board). A
   * chord is aimed at in the middle of its strings.
   *
   * Mirrors the worker's playback scroll for a steady tempo and a full-tab
   * loop — the boss tabs' case; a sub-loop or a turned board is not aimed at.
   */
  const locateNote = (noteKey: string, aheadSec = 0, along?: number): TabNotePoint | null => {
    const canvas = canvasRef.current;
    const W = containerSize.width;
    const H = containerSize.height;
    if (!canvas || quarterTurned || W <= 0 || H <= 0 || renderData.totalBeats <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const index = renderData.renderBeats.findIndex((beat) => beat.notes.some((note) => note.noteKey === noteKey));
    if (index < 0) return null;
    const beat = renderData.renderBeats[index];
    const noteY = beat.notes.reduce((sum, note) => sum + note.noteY, 0) / beat.notes.length;

    const elapsed =
      audioContext && audioStartTime != null
        ? audioContext.currentTime - audioStartTime
        : startTime !== null
          ? (Date.now() - startTime) / 1000
          : null;
    const viewW = W / vscale;
    let scrollX = pausedScrollRef.current.scrollX;
    let shift = 0;
    if (isPlaying && elapsed !== null) {
      const beats = Math.max(0, elapsed + aheadSec) * (bpm / 60);
      const pass = Math.floor(beats / renderData.totalBeats);
      const wrapped = beats - pass * renderData.totalBeats;
      const cursor = pass * xMap.totalX + beatToX(xMap, wrapped);
      // Judged late enough that the tab came round: the note is the last pass's.
      shift = pass * xMap.totalX - (beat.offsetX > wrapped ? xMap.totalX : 0);
      scrollX = style?.pagedScroll
        ? pagedScrollX(
            pageStarts(renderData.measureEndXs.map((end) => beatToX(xMap, end)), xMap.totalX, viewW - gutterW, !!style?.pageReadAhead),
            pass * xMap.totalX,
            cursor - pass * xMap.totalX,
          )
        : Math.max(0, cursor - viewW / 4);
    }
    // From the note's head to the end of its tail, in world px.
    const head = xMap.xs[index] + 4 + pillHeight / 2 + shift;
    const span = Math.max(0, (xMap.xs[index + 1] ?? xMap.totalX) + shift - pillHeight / 2 - head);
    // Its tail end, or the first part of it still on the board.
    const onBoard = scrollX - gutterW + AIM_MARGIN_PX / vscale;
    const share =
      along ?? (span > 0 ? Math.min(1, Math.max(Math.max(0, span - AIM_TAIL_PX) / span, (onBoard - head) / span)) : 0);
    const x = (gutterW + head + share * span - scrollX) * vscale;
    if (along === undefined && (x < 0 || x > W)) return null;
    return {
      x: rect.left + ((rightToLeft ? W - x : x) * rect.width) / W,
      y: rect.top + (noteY * vscale * rect.height) / H,
      board: containerRef?.current ?? null,
      along: share,
    };
  };

  return { perfStats: perf ? perfStats : null, showRestWarning, isRestActive, handleDragStart, handleDragMove, handleDragEnd, handleHover, handleHoverEnd, resetSeek, seekWorker, scrollToBeat, locateNote };
}
