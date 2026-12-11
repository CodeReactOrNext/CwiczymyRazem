import { cn } from "assets/lib/utils";
import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import type { FillFeed } from "feature/exercisePlan/views/PracticeSession/utils/fillFeed";
import type { LearnFocus } from "feature/exercisePlan/views/PracticeSession/utils/learnSteps";
import type { LivePitch } from "feature/exercisePlan/views/PracticeSession/utils/pitchScoring";
import { registerTabNoteLocator } from "feature/exercisePlan/views/PracticeSession/utils/tabNoteLocator";
import type { NoteTiming } from "feature/exercisePlan/views/PracticeSession/utils/timingGrade";
import { useTranslation } from "hooks/useTranslation";
import { SkipBack } from "lucide-react";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";

import { CountInOverlay } from "./CountInOverlay";
import { mirrorBoardStyle, pointerAlongBoard } from "./tablatureDirection";
import { staffLineSpacing } from "./tablatureStringRows";
import { TabPerfOverlay, usePageFrameLog, useTabPerfFlag } from "./TabPerfOverlay";
import { useAmbientMicGlow } from "./useAmbientMicGlow";
import { STRING_SPACING, useTablatureRenderData } from "./useTablatureRenderData";
import type { TablatureSelection, TablatureStylePatch, TuningGutterString } from "./useTablatureWorkerBridge";
import { TAB_BASE_HEIGHT, useTablatureWorkerBridge } from "./useTablatureWorkerBridge";

/** Wash under the staff in cinema mode: dark enough to bind the notes together
 *  over a moving picture, light enough that the video still reads through. */
const CINEMA_BOARD_WASH = "rgba(0, 0, 0, 0.35)";
/** Stable default, so a viewer without timings doesn't re-post an empty map every render. */
const NO_TIMINGS: Record<string, NoteTiming> = {};

/** Bravura's quarter rest (U+E4E5), the board's own engraving. The page has no music
 *  font, so the text "𝄽" fell back to whatever the system had and came out a squiggle. */
const RestGlyph = () => (
  <svg aria-hidden viewBox='0 -380 270 760' className='h-3.5 w-auto shrink-0' fill='currentColor'>
    <path
      transform='scale(1,-1)'
      d='M117 -366c-73 56 -116 105 -116 155c0 53 39 96 82 96c5 0 11 -3 16 -3c4 -1 12 -3 16 -3c5 0 9 1 11 5c1 1 1 3 1 4c0 2 -4 10 -6 14c-13 21 -27 40 -43 60l-49 60s-10 10 -10 24c0 8 4 19 14 29c45 47 60 90 60 127c0 72 -57 123 -61 134c-3 6 -4 11 -4 16c0 14 10 21 20 21c6 0 13 -3 18 -8c17 -17 165 -193 165 -193s4 -9 4 -19c0 -5 -1 -10 -4 -15c-26 -41 -62 -89 -66 -147c0 -4 -1 -9 -1 -13c0 -56 31 -93 69 -139c11 -12 37 -45 37 -57c0 -3 -2 -4 -5 -4c-2 0 -4 0 -7 1c-1 0 -2 1 -3 1c-16 6 -49 17 -78 17c-42 0 -63 -32 -63 -73c0 -9 1 -18 4 -26c2 -9 13 -36 26 -36c8 -7 16 -15 16 -24c0 -2 -1 -4 -2 -7c-1 -4 -8 -6 -15 -6c-8 0 -18 3 -26 9z'
    />
  </svg>
);

interface TablatureViewerProps {
  measures?: TablatureMeasure[];
  bpm: number;
  isPlaying: boolean;
  startTime: number | null;
  countInRemaining?: number;
  className?: string;
  frequencyRef?: React.MutableRefObject<number>;
  isListening?: boolean;
  hitNotes?: Record<string, boolean | number>;
  missedNotes?: Record<string, boolean>;
  /** noteKey -> how the hit was timed; an off-beat hit marks where it was played. */
  noteTimings?: Record<string, NoteTiming>;
  /** The bend under the cursor, read every frame to animate how far it has gone. */
  livePitchRef?: React.MutableRefObject<LivePitch | null>;
  /** Hits and holds straight from the matching loop — the fill is drawn from them. */
  fillFeedRef?: React.MutableRefObject<FillFeed> | null;
  currentBeatsElapsed?: number;
  hideNotes?: boolean;
  audioContext?: AudioContext | null;
  audioStartTime?: number | null;
  resetKey?: number;
  hideDynamicsLane?: boolean;
  volumeRef?: React.MutableRefObject<number>;
  onSeek?: (beatPosition: number) => void;
  /** Current playhead position in beats — drives the "From the start" button
   *  whenever paused away from 0, whether that's from a manual seek or just
   *  having played partway through. */
  currentBeat?: number;
  /** An opaque full-screen surface is covering the board, so the canvas paints
   *  for nobody. Playback carries on; only the drawing stops. */
  obscured?: boolean;
  loopStartBeat?: number | null;
  loopEndBeat?: number | null;
  /** The exercise's time runs out here (beats after the start, across passes):
   *  the board draws nothing past it. null = the tab loops on. */
  playUntilBeat?: number | null;
  /** Populated by the viewer so callers (e.g. minimap) can drive the canvas cursor without a canvas click */
  seekWorkerRef?: React.MutableRefObject<((beat: number, smooth?: boolean) => void) | null>;
  /** Populated with a "park the view at this beat" callback — lets a caller mirror
   *  its own horizontal scrollbar (the tab editor's grid) onto the preview,
   *  without moving the playback cursor. The second argument names a beat that
   *  must stay on screen even if that means overriding the first. */
  scrollToBeatRef?: React.MutableRefObject<
    ((beat: number, keepVisibleBeat?: number | null) => void) | null
  >;
  /** Populated with the CSS pixel width of the canvas container so parent can derive viewport beats */
  viewerWidthRef?: React.MutableRefObject<number>;
  /** Horizontal zoom multiplier for the score (1 = default). */
  zoom?: number;
  /** Viewer height in px — the score scales with it (base 300px). */
  heightPx?: number;
  /** Per-string tuning legend for the left gutter (string 1 = high e … 6 = low E).
   *  Passed only from the practice session; omit elsewhere to keep the plain tab. */
  tuningStrings?: TuningGutterString[];
  /** Lines on the staff — 4 for a bass tab. Omit for the guitar's six. */
  stringCount?: number;
  /** Look settings forwarded to the worker (pill shape, colours, visible layers). */
  style?: TablatureStylePatch;
  /** Cinema mode: all but drop the board colour so the backing video shows
   *  through. Only the CSS backdrop — the worker keeps painting the gutter and
   *  bend labels in the board colour, which is what makes them legible. */
  cinema?: boolean;
  /** No backdrop at all: the surface under the board is its parent's (stage mode's glass).
   *  The worker still paints in the board colour where legibility needs it. */
  bare?: boolean;
  /** Highlights the beats/strings an editor has selected. Memoize it — a new
   *  object identity means a new message to the worker. */
  selection?: TablatureSelection | null;
  /** Per-string fret-pill colours. Baked into the render data, so it must be
   *  passed here — the worker only uses its own copy for slide lines. */
  palette?: readonly string[];
  /** Ambient mic-reactive glow under the tab. Defaults to on when a volumeRef is given. */
  ambientGlow?: boolean;
  /** Light board — flips the HTML chips drawn over the canvas so they stay readable. */
  isLightBoard?: boolean;
  /** Turned a quarter clockwise by its parent (`QUARTER_TURN_STYLE`) — the pointer then runs
   *  along the music in y. */
  quarterTurned?: boolean;
  /** Learn mode: the beat the player has to play next. Memoize it — a new
   *  object identity means a new message to the worker. */
  learnFocus?: LearnFocus | null;
  /** Cap on the canvas's pixel ratio — see the bridge's `maxDpr`. */
  maxDpr?: number;
  /** Called once if the board can't hold the frame rate while playing. Keep it stable. */
  onSlowFrames?: () => void;
  /** Where the cursor stands on the canvas — see the bridge's `onCursor`. Keep it stable. */
  onCursor?: (x: number, scale: number) => void;
  /** Someone else shows the count-in (the stage, over the tab): the board keeps clear. */
  hideCountIn?: boolean;
}

const TablatureViewerInner = ({
  measures,
  bpm,
  isPlaying,
  startTime,
  countInRemaining = 0,
  className,
  frequencyRef,
  hitNotes = {},
  missedNotes = {},
  noteTimings = NO_TIMINGS,
  livePitchRef,
  fillFeedRef = null,
  hideNotes = false,
  audioContext,
  audioStartTime,
  resetKey,
  hideDynamicsLane = false,
  volumeRef,
  onSeek,
  currentBeat = 0,
  obscured = false,
  loopStartBeat,
  loopEndBeat,
  playUntilBeat = null,
  seekWorkerRef,
  scrollToBeatRef,
  viewerWidthRef,
  zoom = 1,
  heightPx = TAB_BASE_HEIGHT,
  tuningStrings,
  stringCount,
  style: baseStyle,
  cinema = false,
  bare = false,
  selection,
  ambientGlow = true,
  palette,
  isLightBoard = false,
  quarterTurned = false,
  learnFocus = null,
  maxDpr,
  onSlowFrames,
  onCursor,
  hideCountIn = false,
}: TablatureViewerProps) => {
  const { t } = useTranslation("session");
  const canvasRef      = useRef<HTMLCanvasElement>(null);
  const containerRef   = useRef<HTMLDivElement>(null);
  const ambientGlowRef = useRef<HTMLDivElement>(null);

  const [containerSize, setContainerSize] = useState({ width: 0, height: 256 });

  // Any other number of strings than six goes to the worker as part of the
  // look, with the gap between lines spread so the staff keeps its height.
  const style = useMemo<TablatureStylePatch | undefined>(
    () => stringCount === undefined
      ? baseStyle
      : { ...baseStyle, stringCount, stringSpacing: staffLineSpacing(baseStyle?.stringSpacing ?? STRING_SPACING, stringCount) },
    [baseStyle, stringCount],
  );

  // The worker draws the gutter and the selection at rows it works out itself,
  // so it must receive the very same spacing and string order this render data
  // was built with (both come from `style`).
  const renderData = useTablatureRenderData(measures, palette, style?.stringSpacing, style?.flipStrings, style?.stringCount);

  const perf = useTabPerfFlag();
  usePageFrameLog(isPlaying && !obscured, audioContext);
  const { perfStats, showRestWarning, handleDragStart, handleDragMove, handleDragEnd, handleHover, handleHoverEnd, resetSeek, seekWorker, scrollToBeat, locateNote } = useTablatureWorkerBridge({
    canvasRef, containerRef, containerSize, renderData,
    isPlaying, startTime, audioStartTime, bpm, countInRemaining,
    hitNotes, missedNotes, noteTimings, livePitchRef, fillFeedRef, hideNotes, hideDynamicsLane,
    measures, resetKey, audioContext, volumeRef, onSeek,
    loopStartBeat, loopEndBeat, playUntilBeat, zoom, tuningStrings, style, selection, obscured,
    quarterTurned, learnFocus, maxDpr, onSlowFrames, onCursor, perf,
  });
  const along = (pointer: { clientX: number; clientY: number }) =>
    pointerAlongBoard(pointer, quarterTurned);

  // Offer the notes to a game mode that aims at them — the latest layout, one registration.
  const locateNoteRef = useRef(locateNote);
  useEffect(() => {
    locateNoteRef.current = locateNote;
  });
  useEffect(
    () => registerTabNoteLocator((noteKey, aheadSec, share) => locateNoteRef.current(noteKey, aheadSec, share)),
    [],
  );

  // Expose seekWorker so parent (TablatureSection minimap) can drive the canvas cursor
  useEffect(() => {
    if (seekWorkerRef) seekWorkerRef.current = seekWorker;
  }, [seekWorkerRef, seekWorker]);

  // Same deal for the scroll-only variant (tab editor grid → preview).
  useEffect(() => {
    if (scrollToBeatRef) scrollToBeatRef.current = scrollToBeat;
  }, [scrollToBeatRef, scrollToBeat]);

  // Expose CSS container width so parent can compute viewport beats for the minimap
  useEffect(() => {
    if (viewerWidthRef) viewerWidthRef.current = containerSize.width;
  }, [viewerWidthRef, containerSize.width]);

  // The glow rewrites three style properties on a large blurred element every
  // frame — worth it when you can see it react to your playing, pure cost when
  // the board is covered or the effect is switched off entirely.
  useAmbientMicGlow(ambientGlowRef, volumeRef, frequencyRef, ambientGlow && !obscured);

  useEffect(() => {
    // The canvas fills the content box, so the padding is not board: counting it
    // made the bitmap wider and taller than the box it is shown in.
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const pad = getComputedStyle(el);
      setContainerSize({
        width:  Math.max(0, el.clientWidth  - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)),
        height: Math.max(0, el.clientHeight - parseFloat(pad.paddingTop)  - parseFloat(pad.paddingBottom)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // Not just "seeked away from 0" — also true after simply playing partway
  // through and pausing, so the button is there whenever it's actually useful.
  // (The stage keeps it with its own keys: on its board it lay over the counting.)
  const showReset = !isPlaying && !!onSeek && !bare && currentBeat > 0.01;

  return (
    <div
      className={cn(
        "w-full px-4 pb-4 pt-0 relative select-none overflow-hidden",
        // The neck runs on to the edge the music comes in from: a margin there
        // cut it short, as if the tab ended.
        style?.rightToLeft ? "pl-0" : "pr-0",
        // Square corners would give the wash away as a stray rectangle.
        cinema && "rounded-lg",
        // On someone else's surface the parent owns the margins.
        bare && "pb-0",
        !isPlaying && onSeek && "cursor-pointer",
        !isPlaying && !onSeek && "cursor-grab active:cursor-grabbing",
        className,
      )}
      style={{
        height: heightPx,
        // Cinema keeps a thin black wash under the staff — enough to hold the
        // notes together over a moving picture without hiding it.
        backgroundColor: bare ? "transparent" : cinema ? CINEMA_BOARD_WASH : style?.background ?? "#09090b",
      }}
      ref={containerRef}
      onMouseDown={(e)  => handleDragStart(along(e))}
      onMouseMove={(e)  => { handleDragMove(along(e)); handleHover(along(e)); }}
      onMouseUp={(e)    => handleDragEnd(along(e))}
      onMouseLeave={(e) => { handleDragEnd(along(e)); handleHoverEnd(); }}
      onTouchStart={(e) => handleDragStart(along(e.touches[0]))}
      onTouchMove={(e)  => handleDragMove(along(e.touches[0]))}
      onTouchEnd={(e)   => { const touch = e.changedTouches[0]; handleDragEnd(touch ? along(touch) : undefined); }}
    >
      {/* The right-to-left board is this one flip: the renderer keeps drawing
          left to right in its own coordinates, and the gutter, the cursor and
          the scrolling all mirror with it. Only pointer coordinates (see the
          bridge) and the text the worker draws have to be told about it. */}
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", position: "relative", zIndex: 10, transform: mirrorBoardStyle(!!style?.rightToLeft) }} />

      {volumeRef && ambientGlow && (
        <div
          ref={ambientGlowRef}
          className="absolute inset-x-0 bottom-0 pointer-events-none mix-blend-screen opacity-0"
          style={{
            height: '150%',
            background: 'radial-gradient(circle at 50% 100%, rgba(16, 185, 129, 0.15) 0%, rgba(16, 185, 129, 0.05) 50%, transparent 80%)',
            transformOrigin: 'bottom',
            zIndex: 1,
            // No CSS transition: the loop already eases the level frame by
            // frame, and a transition restarted on every frame only added work.
          }}
        />
      )}

      {!hideCountIn && <CountInOverlay count={countInRemaining} bpm={bpm} />}
      {perf && <TabPerfOverlay stats={perfStats} />}

      {showRestWarning && countInRemaining === 0 && (
        <div className="absolute top-2 right-3 pointer-events-none z-10">
          {/* A solid face, no blur: blurred, the note under the chip smeared into it. */}
          <div className={cn(
            "flex items-center gap-1.5 text-xs px-3 py-1 rounded-lg",
            isLightBoard ? "bg-white text-zinc-600" : "bg-zinc-800 text-zinc-300",
          )}>
            <RestGlyph />
            <span>{t("tab.rest")}</span>
          </div>
        </div>
      )}

      {showReset && (
        <button
          onClick={(e) => { e.stopPropagation(); resetSeek(); }}
          className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-lg bg-zinc-900/85 px-3 py-1.5 text-xs font-semibold text-zinc-400 backdrop-blur-sm hover:bg-zinc-800 hover:text-white transition-colors border border-white/10"
        >
          <SkipBack className="h-3 w-3" />
          {t("tab.from_start")}
        </button>
      )}
    </div>
  );
};

export const TablatureViewer = memo(TablatureViewerInner, (prev, next) =>
  Object.is(prev.measures,     next.measures)      &&
  prev.bpm              === next.bpm               &&
  prev.isPlaying        === next.isPlaying          &&
  prev.startTime        === next.startTime          &&
  prev.audioStartTime   === next.audioStartTime     &&
  prev.countInRemaining === next.countInRemaining   &&
  prev.hideNotes        === next.hideNotes          &&
  prev.resetKey         === next.resetKey           &&
  prev.className        === next.className          &&
  prev.hitNotes         === next.hitNotes           &&
  prev.missedNotes      === next.missedNotes        &&
  prev.noteTimings      === next.noteTimings        &&
  prev.livePitchRef      === next.livePitchRef        &&
  prev.fillFeedRef       === next.fillFeedRef         &&
  prev.hideDynamicsLane === next.hideDynamicsLane   &&
  prev.currentBeat      === next.currentBeat        &&
  prev.obscured         === next.obscured           &&
  prev.loopStartBeat    === next.loopStartBeat      &&
  prev.loopEndBeat      === next.loopEndBeat         &&
  prev.playUntilBeat    === next.playUntilBeat       &&
  prev.zoom             === next.zoom               &&
  prev.heightPx         === next.heightPx           &&
  prev.tuningStrings    === next.tuningStrings      &&
  prev.stringCount      === next.stringCount        &&
  prev.style            === next.style              &&
  prev.selection        === next.selection          &&
  prev.ambientGlow      === next.ambientGlow        &&
  // Cinema swaps the board's background for the see-through wash over the video,
  // and volumeRef decides whether the mic glow is mounted under the staff —
  // without these a toggle while paused (nothing else changing) never showed.
  prev.cinema           === next.cinema             &&
  prev.bare             === next.bare               &&
  prev.volumeRef        === next.volumeRef          &&
  prev.palette          === next.palette            &&
  prev.isLightBoard     === next.isLightBoard        &&
  prev.quarterTurned    === next.quarterTurned      &&
  prev.learnFocus       === next.learnFocus         &&
  prev.maxDpr           === next.maxDpr             &&
  prev.onSlowFrames     === next.onSlowFrames       &&
  prev.onCursor         === next.onCursor            &&
  prev.hideCountIn      === next.hideCountIn
);
