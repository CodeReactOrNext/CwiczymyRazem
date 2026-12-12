import { buttonVariants } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { TakeFretboardFeed } from "feature/takes/components/TakeFretboardFeed";
import { useTranslation } from "hooks/useTranslation";
import { Clapperboard, Repeat, Settings2, SlidersHorizontal, Timer, X, ZoomIn, ZoomOut } from "lucide-react";
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { TablatureMeasure } from "../../../types/exercise.types";
import { useGuitarTuningContext } from "../contexts/GuitarTuningContext";
import { useNoteMarks, useNoteMatchingContext } from "../contexts/NoteMatchingContext";
import { useSessionUI } from "../contexts/SessionUIContext";
import { useTabOverlay } from "../contexts/TabOverlayContext";
import { useTabPlayUntilStore } from "../hooks/tabPlayUntilStore";
import { createBeatClock } from "../hooks/tempoBeatClock";
import { FIT_MIN_OVER_VIDEO_PX, useFitTabHeight } from "../hooks/useFitTabHeight";
import { StageCountIn } from "../stage/StageCountIn";
import { type StageCursor, StageEffects } from "../stage/StageEffects";
import { StageGlassLight } from "../stage/StageGlassLight";
import { STAGE_GLASS_BOTTOM_PX, useStageLayout, useStageModeStore } from "../stage/stageModeStore";
import { StageProgress } from "../stage/StageProgress";
import { StageScore } from "../stage/StageScore";
import { STAGE_VIDEO_TAB_BOTTOM_PX, useStageVideoLayout } from "../stage/stageVideoLayout";
import { accuracyPerMeasure } from "../utils/measureAccuracy";
import { buildTabSections } from "../utils/tabSections";
import { AlphaTabScoreViewer } from "./AlphaTabScoreViewer";
import { alphaTexStaffHeader } from "./AlphaTabScoreViewer/tablatureToAlphaTex";
import { FingeringHand } from "./FingeringHand/FingeringHand";
import { LearnModeBar } from "./LearnModeBar";
import { MicHud } from "./MicHud";
import { TablatureMinimapBar } from "./TablatureMinimapBar";
import {
  LITE_MAX_DPR,
  liteTablatureStyle,
  NOTE_SPACING_MAX,
  NOTE_SPACING_MIN,
  PHONE_MAX_DPR,
  stageTablatureStyle,
  useTablatureSettings,
  useTablatureStyle,
} from "./tablatureSettings";
import { TablatureSettingsDialog } from "./TablatureSettingsDialog";
import { tuningGutterStrings } from "./tablatureStringRows";
import { TablatureViewer } from "./TablatureViewer";
import { useAutoTabZoom } from "./useAutoTabZoom";
import {
  TablatureResizeHandle,
  useTablatureHeight,
} from "./useTablatureHeight";
import { useTablatureRenderData } from "./useTablatureRenderData";
import type { TuningGutterString } from "./useTablatureWorkerBridge";
import { useTabLiteMode, useTouchPrimary } from "./useTabLiteMode";

// The floating control and the "Note spacing" slider in settings drive one and
// the same stored value, so the two can never disagree.
const ZOOM_STEP = 0.05;

const clampZoom = (z: number) =>
  Math.round(Math.min(NOTE_SPACING_MAX, Math.max(NOTE_SPACING_MIN, z)) * 100) /
  100;

/** The small pressable chips beside the tab. */
const TOOL_CHIP = cn(
  buttonVariants({ variant: "subtle", size: "sm" }),
  "justify-start gap-1.5 [&_svg]:size-3.5",
);

/** Keys floating over the notation: an opaque face, so the tab can't show through. */
const tabKey = (size: "default" | "icon") =>
  cn(
    buttonVariants({ variant: "subtle", size }),
    "bg-zinc-800 hover:bg-zinc-700 [&_svg]:size-3.5",
  );

/**
 * The strip those keys take at the board's foot (bottom-3, h-9 and a gap),
 * passed down for a board laid over the tab (TabOverlayContext) to keep clear of.
 */
const CORNER_KEYS_ROOM = { "--tab-keys-room": "3.5rem" } as React.CSSProperties;

interface TablatureSectionProps {
  /** The fitted note spacing and any later change to it are remembered under this. */
  exerciseId?: string;
  activeTablature: TablatureMeasure[];
  rawGpFile?: File;
  /** Tempo baked into the generated alphaTex when there's no rawGpFile (ignored otherwise). */
  baseTempo?: number;
  showAlphaTabScore: boolean;
  /** Stage mode (desktop): the board alone, hanging in the studio room —
   *  see StageRoom. Everything around it steps aside. */
  stage?: boolean;
  stageHasCover?: boolean;
  /** The way into stage mode; absent where the session cannot offer it. */
  onEnterStage?: () => void;
  isAudioPlaying: boolean;
  onSeek?: (beatPosition: number) => void;
  onLoopRestart?: (loopStartBeat: number) => void;
  startTime: number | null;
  effectiveBpm: number;
  isAudioMuted: boolean;
  isMetronomeMuted: boolean;
  /** Session metronome level (0..1) — forwarded to the notation viewer, whose own
   *  AlphaTab click is the only one audible while notation is shown. */
  metronomeVolume?: number;
  /** Overall boost on top of every track's own volume (1 = normal, up to 2 = +100%). */
  masterVolume?: number;
  /** Per-track mute/volume for the notation viewer's underlying synth — MUST be memoized by the caller. */
  trackConfigs?: Record<string, { volume: number; isMuted: boolean }>;
  /** Dynamic backing-track ids, used to map `trackConfigs` onto the score's tracks — MUST be memoized by the caller. */
  backingTrackIds?: string[];
  isMetronomePlaying: boolean;
  countInRemaining: number;
  frequencyRef?: React.MutableRefObject<number>;
  isListening: boolean;
  audioContext?: AudioContext | null;
  audioStartTime?: number | null;
  tabResetKey: number;
  hideNotes?: boolean;
  hideDynamicsLane: boolean;
  volumeRef?: React.MutableRefObject<number>;
  isExamMode?: boolean;
  /** Docks the score/combo HUD next to the minimap instead of floating it above the card. */
  isMicEnabled?: boolean;
  /**
   * An opaque full-screen surface — today the backing-track alignment screen —
   * is covering the session.
   *
   * Playback carries on underneath (the alignment screen is precisely where you
   * listen to the two against each other), but every pixel this section draws
   * while that is true is a pixel nobody can see. So the drawing stops and only
   * the sound goes on.
   */
  obscured?: boolean;
  /** What stands under the board and has to stay on the screen — see useFitTabHeight. */
  belowRef?: React.RefObject<HTMLElement | null>;
}

interface TablatureZoomControlProps {
  zoom: number;
  /** Spacing fitted to the exercise — where the reset goes back to. */
  resetTo: number;
  onChange: (next: number) => void;
}

/** Floating zoom control over the tablature — compress the score to see more at once, or enlarge it. */
function TablatureZoomControl({ zoom, resetTo, onChange }: TablatureZoomControlProps) {
  const { t } = useTranslation("session");
  const atMin = zoom <= NOTE_SPACING_MIN + 1e-6;
  const atMax = zoom >= NOTE_SPACING_MAX - 1e-6;

  return (
    <div className='flex items-center gap-1'>
      <button
        type='button'
        onClick={() => onChange(zoom - ZOOM_STEP)}
        disabled={atMin}
        title={t("tab.zoom_out_hint")}
        aria-label={t("tab.zoom_out")}
        className={tabKey("icon")}>
        <ZoomOut className='h-3.5 w-3.5' />
      </button>
      <button
        type='button'
        onClick={() => onChange(resetTo)}
        title={t("tab.reset_zoom")}
        aria-label={t("tab.reset_zoom")}
        // A readout between the keys, not a key itself; a click still resets.
        className='font-mono min-w-[3rem] rounded px-1 text-center text-[11px] font-semibold tabular-nums text-zinc-300 outline-none transition-colors focus-visible:ring-1 focus-visible:ring-ring hover:text-white'>
        {Math.round(zoom * 100)}%
      </button>
      <button
        type='button'
        onClick={() => onChange(zoom + ZOOM_STEP)}
        disabled={atMax}
        title={t("tab.zoom_in_hint")}
        aria-label={t("tab.zoom_in")}
        className={tabKey("icon")}>
        <ZoomIn className='h-3.5 w-3.5' />
      </button>
    </div>
  );
}

/** Opens the full tablature personalisation dialog. */
function TablatureSettingsButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation("session");
  return (
    <button
      type='button'
      onClick={onOpen}
      title={t("tab.settings")}
      aria-label={t("tab.settings")}
      className={cn(tabKey("default"), "h-9 gap-1.5 px-2.5")}>
      <Settings2 className='h-3.5 w-3.5 shrink-0' />
      <span className='text-[11px] font-semibold'>{t("tab.look")}</span>
    </button>
  );
}

export const TablatureSection = memo(function TablatureSection({
  exerciseId,
  activeTablature,
  rawGpFile,
  baseTempo,
  showAlphaTabScore,
  stage = false,
  stageHasCover = false,
  onEnterStage,
  isAudioPlaying,
  onSeek,
  onLoopRestart,
  startTime,
  effectiveBpm,
  isAudioMuted,
  isMetronomeMuted,
  metronomeVolume,
  masterVolume = 1,
  trackConfigs,
  backingTrackIds,
  isMetronomePlaying,
  countInRemaining,
  frequencyRef,
  isListening,
  audioContext,
  audioStartTime,
  tabResetKey,
  hideNotes,
  hideDynamicsLane,
  volumeRef,
  isExamMode = false,
  isMicEnabled = false,
  obscured = false,
  belowRef,
}: TablatureSectionProps) {
  const { t } = useTranslation("session");
  const { overlay: tabOverlay, gameMode } = useTabOverlay();
  const { livePitchRef, fillFeedRef, learn, markAlphaTabPassStart, calibratedLatencyMs, estimateLatencyMs } = useNoteMatchingContext();
  const { hitNotes, missedNotes, noteTimings } = useNoteMarks();
  // The latency tab timing is judged with: the measured one, else the formula
  // estimate (only meaningful once the input is open).
  const timingLatencyLabel = calibratedLatencyMs !== null
    ? `${calibratedLatencyMs} ms`
    : isListening ? `~${Math.round(estimateLatencyMs())} ms` : null;
  const { openTimingCalibration, openMicSetup } = useSessionUI();
  const { tuning, stringCount, pitchShift } = useGuitarTuningContext();
  const {
    settings,
    palette: playerPalette,
    isLightBoard: playerLightBoard,
    style: playerStyle,
  } = useTablatureStyle();
  // The stage keeps the player's own colours; only a light board goes dark in the room.
  const palette = playerPalette;
  const isLightBoard = stage ? false : playerLightBoard;
  // On a computer only when the player picked it: "auto" leaves a desktop board
  // alone. A tablet gets this board too, with a phone's hardware — there it
  // reports its frames falling behind, and "auto" goes lite as on a phone.
  const lite = useTabLiteMode(false);
  const touchPrimary = useTouchPrimary();
  const setTabSetting = useTablatureSettings((s) => s.set);
  const handleSlowFrames = useCallback(() => setTabSetting("slowBoardSeen", true), [setTabSetting]);
  const tabStyle = useMemo(() => {
    const base = lite ? liteTablatureStyle(playerStyle) : playerStyle;
    return stage
      ? stageTablatureStyle(base, playerLightBoard)
      : { ...base, reportCursor: false, seeThrough: false };
  }, [lite, playerStyle, playerLightBoard, stage]);
  const renderData = useTablatureRenderData(
    activeTablature,
    palette,
    settings.stringSpacing,
    settings.flipStrings,
  );
  const { measureEndXs, totalBeats, tempoMap } = renderData;

  // Left-gutter tuning legend for the flat tab: each string's tuned note under
  // the active tuning.
  // The worker decides which strings light up live from the playback cursor.
  const tuningStrings = useMemo<TuningGutterString[]>(() => {
    // Empty list = no gutter drawn and no content inset, which is exactly what
    // turning the gutter off should do — no worker-side flag needed.
    if (!settings.showTuningGutter) return [];
    return tuningGutterStrings(tuning.notation, stringCount, palette);
  }, [tuning.notation, stringCount, palette, settings.showTuningGutter]);

  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  // The exercise's time ends the tab at the last bar it fits (tabPlayUntil.ts).
  const playUntilBeat = useTabPlayUntilStore(s => s.until?.beat ?? null);
  /**
   * The live playhead, in beats.
   *
   * This used to be state, written from an animation frame — so every frame of
   * every session re-rendered this section, the minimap and the tab viewer, all
   * to move a cursor a couple of pixels. It is a ref now: the minimap reads it
   * per frame and writes the DOM itself, and React never hears about it.
   */
  const currentBeatRef = useRef(0);
  /**
   * Where the playhead came to rest — after a seek, a reset, or a pause.
   *
   * Only these moments need a render: they are the ones that move the cursor
   * with no animation loop running, and the only ones anything else in the tree
   * (the "From the start" button) cares about. There are a handful per session.
   */
  const [restingBeat, setRestingBeat] = useState(0);
  const settleBeat = useCallback((beat: number) => {
    currentBeatRef.current = beat;
    setRestingBeat(beat);
  }, []);
  // Horizontal spread lives in the settings store as "Note spacing", so this
  // floating control and the slider on the settings page stay in lockstep.
  const zoom = settings.noteSpacing;
  const setSetting = useTablatureSettings((s) => s.set);
  // Shared viewer height (tab / notation), persisted to localStorage.
  const { height: draggedHeight, setHeight, isCustom, clearHeight } = useTablatureHeight();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const handleZoomChange = useCallback(
    (next: number) => setSetting("noteSpacing", clampZoom(next)),
    [setSetting],
  );
  const boardRef = useRef<HTMLDivElement>(null);
  // Untouched, the board takes the room there is; dragged, it is as tall as the
  // player made it, even when that pushes the keys under it off the screen.
  const hasVideo = useStageModeStore((s) => s.hasVideo);
  const fitHeight = useFitTabHeight(boardRef, belowRef, !gameMode && !stage, hasVideo ? FIT_MIN_OVER_VIDEO_PX : undefined);
  const { tab: stageHeight, score: scoreSpace } = useStageLayout(stage);
  // A session that plays to a video: the board stands under it, as tall as the two fit together.
  const videoLayout = useStageVideoLayout(hasVideo && stage);
  // The stage counts in over the tab; a video stands there instead where there is one.
  const countsInOverTab = stage && !videoLayout && countInRemaining > 0;
  const height = stage ? (videoLayout?.tabHeight ?? stageHeight) : isCustom ? draggedHeight : (fitHeight ?? draggedHeight);
  // Where the board's cursor stands, for the stage's sparks — written by the worker, read on a hit.
  const stageCursorRef = useRef<StageCursor | null>(null);
  const handleStageCursor = useCallback((x: number, scale: number) => {
    stageCursorRef.current = { x, scale };
  }, []);
  const fitZoom = useAutoTabZoom({
    storageKey: exerciseId,
    measures: activeTablature,
    bpm: effectiveBpm,
    boardRef,
    viewerHeight: height,
    enabled: !showAlphaTabScore,
  });
  const seekedBeatRef = useRef(0);
  const isRestartingRef = useRef(false);
  // Populated by TablatureViewer so minimap clicks can update the canvas cursor
  const seekWorkerRef = useRef<((beat: number, smooth?: boolean) => void) | null>(null);
  // Populated by TablatureViewer with its CSS container width (used by its own auto-scroll)
  const viewerWidthRef = useRef(0);

  // Wrap onSeek to track the last seeked beat for minimap cursor and sync the worker canvas
  const handleSeek = useCallback(
    (beat: number) => {
      seekedBeatRef.current = beat;
      settleBeat(beat);
      seekWorkerRef.current?.(beat);
      onSeek?.(beat);
    },
    [onSeek, settleBeat],
  );

  // Reset the clocks before the playback effect reads the new exercise.
  useEffect(() => {
    seekedBeatRef.current = 0;
    currentBeatRef.current = 0;
  }, [tabResetKey]);

  // Advance the playhead via rAF while playing; also triggers loop restart when
  // end is reached. The position lands in a ref — the minimap paints itself off
  // it — so this loop costs one subtraction and no render at all.
  useEffect(() => {
    isRestartingRef.current = false; // clear guard on every effect re-run (new play session)
    if (!isMetronomePlaying || !startTime || countInRemaining > 0) {
      settleBeat(seekedBeatRef.current);
      return undefined;
    }
    const stageClock = stage && tempoMap.length ? createBeatClock(tempoMap, totalBeats, effectiveBpm) : null;
    let rafId: number;
    const tick = () => {
      // The metronome back-dates startTime by the seeked position, so elapsed
      // already measures from beat 0 — adding seekedBeatRef here would double-count.
      const elapsed = (Date.now() - startTime!) / 1000;
      const rawBeats = stageClock ? stageClock.toBeats(elapsed) : elapsed * (effectiveBpm / 60);

      // Loop restart: fire once when cursor crosses loopEnd
      if (
        !isRestartingRef.current &&
        onLoopRestart &&
        loopStart !== null &&
        loopEnd !== null &&
        loopEnd > loopStart &&
        rawBeats >= loopEnd
      ) {
        isRestartingRef.current = true;
        seekedBeatRef.current = loopStart;
        onLoopRestart(loopStart);
        return; // stop this rAF frame; effect will restart after metronome cycles
      }

      let beat: number;
      if (
        loopStart !== null &&
        loopEnd !== null &&
        loopEnd > loopStart &&
        rawBeats >= loopStart
      ) {
        const loopDur = loopEnd - loopStart;
        const relBeat = rawBeats - loopStart;
        beat = loopStart + (relBeat % loopDur);
      } else {
        beat = totalBeats > 0 ? rawBeats % totalBeats : 0;
      }
      // Track the displayed position so pausing / count-in / restart bridging
      // (the early-return branch above) resumes from where the cursor actually is.
      seekedBeatRef.current = beat;
      currentBeatRef.current = beat;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isMetronomePlaying,
    startTime,
    effectiveBpm,
    totalBeats,
    tempoMap,
    stage,
    countInRemaining,
    loopStart,
    loopEnd,
    onLoopRestart,
    settleBeat,
  ]);

  // Learn mode keeps no time, so nothing moves the cursor: park it on the note
  // the lesson is waiting for. The metronome stays out of it (no onSeek).
  const learnBeat = learn?.enabled ? learn.cursorBeat : null;
  useEffect(() => {
    if (learnBeat === null) return;
    seekedBeatRef.current = learnBeat;
    currentBeatRef.current = learnBeat;
    seekWorkerRef.current?.(learnBeat, true);
  }, [learnBeat, tabResetKey, showAlphaTabScore]);
  // Where the cursor rests, as far as the minimap and the "From the start"
  // button are concerned: the lesson's note, or wherever the player last left it.
  const shownBeat = learnBeat ?? restingBeat;

  // The stage's keys offer the way back to the start while the tab rests past it.
  const setStageToStart = useStageModeStore((s) => s.setToStart);
  const canGoToStart = stage && !isMetronomePlaying && shownBeat > 0.01;
  useEffect(() => {
    if (!canGoToStart) return undefined;
    setStageToStart(() => handleSeek(0));
    return () => setStageToStart(null);
  }, [canGoToStart, handleSeek, setStageToStart]);

  const showMinimap =
    !isExamMode && activeTablature.length > 3 && measureEndXs.length > 0;
  const canShowAlphaTabScore = !!rawGpFile || activeTablature.length > 0;

  // Once opened, keep AlphaTabScoreViewer mounted (just hidden) instead of tearing it down
  // whenever the user flips back to the tab view. Fully unmounting/remounting the AlphaTab
  // instance on every toggle raced its own async ready/teardown sequence — after a couple of
  // rapid switches, playback silently stopped resuming. Hiding via CSS keeps the same
  // AlphaTabApi instance alive, so toggling mid-playback is just a play()/stop() call, not a
  // fresh load. Resets per exercise so we don't eagerly load notation the user never opens.
  const [scoreEverShown, setScoreEverShown] = useState(showAlphaTabScore);
  const [prevResetKey, setPrevResetKey] = useState(tabResetKey);
  // Adjust state during render (React's documented pattern for "reset on prop change")
  // rather than in an effect — avoids an extra render pass and the cascading-setState lint rule.
  if (prevResetKey !== tabResetKey) {
    setPrevResetKey(tabResetKey);
    setLoopStart(null);
    setLoopEnd(null);
    setRestingBeat(0);
    setScoreEverShown(showAlphaTabScore);
  } else if (showAlphaTabScore && !scoreEverShown) {
    setScoreEverShown(true);
  }

  // Per-measure pitch-detect accuracy (mic mode only): share of that measure's
  // notes played correctly so far, keyed the same way as hitNotes/missedNotes
  // (`${measureIdx}-${beatIdx}-${noteIdx}`) so no extra bookkeeping is needed.
  // null = the loop hasn't reached that measure yet this pass, so the nav cell
  // stays unfilled instead of reading as a 0%.
  const measureAccuracy = useMemo<(number | null)[] | undefined>(
    () => (isMicEnabled ? accuracyPerMeasure(activeTablature, hitNotes, missedNotes) : undefined),
    [activeTablature, hitNotes, missedNotes, isMicEnabled],
  );

  // The song's named parts (a Guitar Pro file's markers): the navigator folds
  // every one but the section being played into a single block.
  const sections = useMemo(() => buildTabSections(activeTablature), [activeTablature]);
  // The section the navigator has open, so it can be looped in one press.
  const [openSection, setOpenSection] = useState<{ startBeat: number; endBeat: number } | null>(null);

  // The player's input: its timing, then the same setup as the input menu's
  // "Input setup", where it was hard to find — device, level, tuning, timing.
  const micTools = isMicEnabled
    ? [
      { key: "timing", Icon: Timer, label: t("timing.title"), hint: t("tab.calibrate_hint"), onClick: openTimingCalibration },
      { key: "setup", Icon: SlidersHorizontal, label: t("media.recalibrate"), hint: undefined, onClick: openMicSetup },
    ]
    : [];
  const timingLatency = timingLatencyLabel && (
    <span
      className={cn("tabular-nums", calibratedLatencyMs === null && "text-zinc-500")}
      title={calibratedLatencyMs === null ? t("timing.estimate") : undefined}>
      ({timingLatencyLabel})
    </span>
  );

  // Song navigator strip — shared between the score (notation) view and the
  // canvas tab view, since both drive the same seek/loop wiring off `activeTablature`.
  // The input's keys are on it only over the score: the tab has them in the row under it.
  const navigatorRow = (withMicTools: boolean) => !stage && (showMinimap || (isMicEnabled && (withMicTools || !gameMode))) && (
    <div
      className={cn(
        "flex items-center gap-6",
      )}>
      <div className='min-w-0 flex-1'>
        {showMinimap && (
          <TablatureMinimapBar
            measureEndXs={measureEndXs}
            totalBeats={totalBeats}
            currentBeatRef={currentBeatRef}
            beatVersion={shownBeat}
            loopStart={loopStart}
            loopEnd={loopEnd}
            isPlaying={isMetronomePlaying && countInRemaining === 0}
            paused={obscured}
            measureAccuracy={measureAccuracy}
            sections={sections}
            onOpenSectionChange={setOpenSection}
            onSeek={handleSeek}
            onLoopRangeChange={(s, e) => {
              setLoopStart(s);
              setLoopEnd(e);
            }}
          />
        )}
      </div>
      {/* Fixed slot: showing/hiding the button must not resize the strip. */}
      <div className='flex w-[132px] shrink-0 justify-end'>
        {showMinimap && openSection && (loopStart === null || loopEnd === null) && (
          <button
            type='button'
            onClick={() => {
              setLoopStart(openSection.startBeat);
              setLoopEnd(openSection.endBeat);
            }}
            title={t("tab.loop_section_hint")}
            className={TOOL_CHIP}>
            <Repeat className='h-3.5 w-3.5' />
            <span>{t("tab.loop_section")}</span>
          </button>
        )}
        {loopStart !== null && loopEnd !== null && (
          <button
            onClick={() => {
              setLoopStart(null);
              setLoopEnd(null);
            }}
            title={t("tab.remove_loop")}
            className={TOOL_CHIP}>
            <X className='h-3.5 w-3.5' />
            <span>{t("tab.clear_loop")}</span>
          </button>
        )}
      </div>
      {withMicTools && micTools.length > 0 && (
        <div className='flex shrink-0 items-center gap-2'>
          {micTools.map(({ key, Icon, label, hint, onClick }) => (
            <button
              key={key}
              type='button'
              onClick={onClick}
              title={hint}
              className={cn(TOOL_CHIP, "shrink-0")}>
              <Icon className='h-3.5 w-3.5' />
              <span>{label}</span>
              {key === "timing" && timingLatency}
            </button>
          ))}
        </div>
      )}
      {isMicEnabled && !gameMode && <MicHud className='mr-1 bg-transparent py-1' />}
    </div>
  );
  const tabNavigator = navigatorRow(false);
  const scoreNavigator = navigatorRow(true);

  return (
    <div
      className={cn(
        "relative w-full rounded-xl",
        stage
          // Stage: the whole screen, the board low in it over the room (StageRoom).
          ? "force-dark pointer-events-none fixed inset-0 z-20 mb-0 rounded-none bg-transparent"
          // The board keeps its own (dark) look in the light theme too.
          : "force-dark mb-4 bg-[#0f0f12]",
      )}
      // A dark board and what stands over it are one surface; a light one is a sheet under the dark strip.
      style={stage || showAlphaTabScore || isLightBoard ? undefined : { backgroundColor: tabStyle.background }}>
      {canShowAlphaTabScore && scoreEverShown && (
        <div
          className={showAlphaTabScore ? undefined : "hidden"}
          // AlphaTab draws the score as SVG and sweeps a cursor across it every
          // frame. Under the alignment screen that is a full-page SVG repaint
          // nobody can see — but this same player is also making the sound being
          // aligned against, so it must keep playing. `visibility` skips the
          // paint while leaving the audio, and the layout AlphaTab renders
          // itself into, exactly as they were.
          style={obscured ? { visibility: "hidden" } : undefined}>
          {scoreNavigator && <div className='px-2 pt-0'>{scoreNavigator}</div>}
          <AlphaTabScoreViewer
            rawGpFile={rawGpFile}
            measures={activeTablature}
            baseTempo={baseTempo}
            staffHeader={alphaTexStaffHeader(tuning)}
            transposeSemitones={pitchShift}
            mode='score'
            isPlaying={isAudioPlaying && showAlphaTabScore}
            countInRemaining={countInRemaining}
            startTime={startTime}
            bpm={effectiveBpm}
            // With other tracks in the score only the guitar goes quiet — its own
            // track mute (trackConfigs.main) does that, and the band plays on.
            volume={isAudioMuted && !backingTrackIds?.length ? 0 : masterVolume}
            isMetronomeMuted={isMetronomeMuted}
            metronomeVolume={metronomeVolume}
            trackConfigs={trackConfigs}
            backingTrackIds={backingTrackIds}
            className='w-full'
            hitNotes={hitNotes}
            missedNotes={missedNotes}
            onLoopRestart={markAlphaTabPassStart}
            heightPx={height}
            resizeHandle={
              <TablatureResizeHandle height={height} onChange={setHeight} onReset={clearHeight} />
            }
          />
        </div>
      )}
      {stage && !showAlphaTabScore && (
        <StageEffects
          boardRef={boardRef}
          cursorRef={stageCursorRef}
          hitNotes={hitNotes}
          hitGlow={playerStyle.hitGlow ?? "#34d399"}
          live={isMicEnabled}
        />
      )}
      {!showAlphaTabScore && (
        <div
          className={cn(
            stage && "absolute",
            // Under a video the glass floats; with no video it runs from edge to
            // edge and stands on the screen's bottom, like a desk in front of the
            // room (a pixel past the sides, which would show its lit edge there).
            stage && (videoLayout ? "inset-x-0 px-[1.5vw]" : "-inset-x-px bottom-0"),
          )}
          style={videoLayout ? { bottom: STAGE_VIDEO_TAB_BOTTOM_PX } : undefined}>
          {/* The score stands right over the tab, where the eyes already are — beside the video, where there is one. */}
          {stage && (
            <div className='relative flow-root'
              style={videoLayout ? undefined : { marginBottom: stageHasCover ? scoreSpace.gap : scoreSpace.centeredGap, height: scoreSpace.height }}>
              {isMicEnabled && !gameMode && (
                <StageScore
                  split={!!videoLayout}
                  className={cn(
                    "transition-opacity duration-fast",
                    videoLayout ? "mb-6 px-3" : "h-full",
                    countsInOverTab && "opacity-0",
                  )}
                />
              )}
              {/* The count-in takes the score's place, so the first notes stay in sight. */}
              {!videoLayout && <StageCountIn count={countInRemaining} bpm={effectiveBpm} />}
            </div>
          )}
          {tabNavigator}
          {!stage && <LearnModeBar />}
          <div
            className={cn(
              "flex items-stretch gap-2",
              // Flat and sharp, on one sheet of dark frosted glass: the room shows
              // through, blurred, and a faint warm light — the lamp's — falls on its top. (The room's
              // photographs are soft already — a depth of field that costs nothing.) It rises in
              // when the stage opens.
              // The neck runs to the glass's edge on the side the music comes in from.
              stage && "pointer-events-auto relative overflow-hidden bg-zinc-950/75 bg-gradient-to-b from-amber-100/[0.05] to-transparent pt-5 backdrop-blur-xl duration-slow animate-in fade-in slide-in-from-bottom-4",
              stage && videoLayout && "rounded-2xl pb-1",
              stage && (settings.rightToLeft
                ? videoLayout ? "pr-2" : "pr-[1.5vw]"
                : videoLayout ? "pl-2" : "pl-[1.5vw]"),
            )}
            // The strip under the board, where the room's keys come up.
            style={stage && !videoLayout ? { paddingBottom: STAGE_GLASS_BOTTOM_PX } : undefined}>
          {stage && <StageGlassLight />}
          {stage && !videoLayout && (
            <StageProgress
              beatRef={currentBeatRef}
              restingBeat={shownBeat}
              playing={isMetronomePlaying}
              totalBeats={totalBeats}
              tempoMap={tempoMap}
              bpm={effectiveBpm}
            />
          )}
          {/* The hand for the current grip — draws nothing unless the notes carry fingering. */}
          {settings.showFingeringHand && !hideNotes && !stage && !obscured && (
            <FingeringHand
              measures={activeTablature}
              currentBeatRef={currentBeatRef}
              restingBeat={shownBeat}
              isPlaying={isMetronomePlaying && countInRemaining === 0}
              boardHeight={height}
            />
          )}
          {/* What a camera take draws its fretboard from (feature/takes). */}
          <TakeFretboardFeed tablature={activeTablature} isPlaying={isMetronomePlaying} />
          {/* What a video take films (feature/takes): the board, without the controls on it. */}
          <div
            ref={boardRef}
            data-take-region='board'
            className='relative min-w-0 flex-1'
            style={stage ? undefined : CORNER_KEYS_ROOM}>
            {tabOverlay}
            <TablatureViewer
              measures={activeTablature}
              bpm={effectiveBpm}
              isPlaying={isMetronomePlaying}
              startTime={startTime}
              countInRemaining={countInRemaining}
              className={cn("w-full", !stage && (tabNavigator || learn?.enabled ? "rounded-b-xl" : "rounded-xl"))}
              frequencyRef={frequencyRef}
              isListening={isListening}
              hitNotes={hitNotes}
              missedNotes={missedNotes}
              noteTimings={noteTimings}
              livePitchRef={livePitchRef}
              fillFeedRef={fillFeedRef}
              currentBeatsElapsed={0}
              hideNotes={hideNotes}
              audioContext={audioContext}
              audioStartTime={audioStartTime}
              resetKey={tabResetKey}
              hideDynamicsLane={hideDynamicsLane}
              volumeRef={volumeRef}
              onSeek={handleSeek}
              currentBeat={shownBeat}
              obscured={obscured}
              loopStartBeat={loopStart}
              loopEndBeat={loopEnd}
              playUntilBeat={playUntilBeat}
              seekWorkerRef={seekWorkerRef}
              learnFocus={learn?.enabled ? learn.focus : null}
              viewerWidthRef={viewerWidthRef}
              zoom={zoom}
              heightPx={height}
              tuningStrings={tuningStrings}
              stringCount={stringCount}
              style={tabStyle}
              cinema={stage}
              bare={stage}
              hideCountIn={stage && !videoLayout}
              onCursor={stage ? handleStageCursor : undefined}
              maxDpr={lite ? LITE_MAX_DPR : touchPrimary && !stage ? PHONE_MAX_DPR : undefined}
              onSlowFrames={touchPrimary && !stage ? handleSlowFrames : undefined}
              // A tablet's board follows the phone's glow switch (off by default):
              // the glow is a large blended layer rewritten every frame.
              ambientGlow={(touchPrimary && !stage ? settings.ambientGlowPhone : settings.ambientGlow) && !lite}
              palette={palette}
              isLightBoard={isLightBoard}
            />
            {!stage && (
            <div
              data-take-hide
              // Playing, nobody needs them: they step back until the mouse comes.
              className={cn(
                "absolute bottom-3 right-3 z-20 flex items-center gap-2 transition-opacity duration-base",
                isMetronomePlaying && "opacity-40 focus-within:opacity-100 hover:opacity-100",
              )}>
              {micTools.length > 0 && (
                <div className='mr-2 flex items-center gap-2'>
                  {micTools.map(({ key, Icon, label, hint, onClick }) => (
                    <button
                      key={key}
                      type='button'
                      onClick={onClick}
                      title={hint}
                      className={cn(tabKey("default"), "h-9 gap-1.5 px-2.5 text-[11px]")}>
                      <Icon className='h-3.5 w-3.5 shrink-0' />
                      <span className='font-semibold'>{label}</span>
                      {key === "timing" && timingLatency}
                    </button>
                  ))}
                </div>
              )}
              {onEnterStage && (
                <button
                  type='button'
                  onClick={onEnterStage}
                  title={t("tab.stage_hint")}
                  className={cn(tabKey("default"), "h-9 gap-1.5 px-2.5")}>
                  <Clapperboard className='h-3.5 w-3.5 shrink-0' />
                  <span className='text-[11px] font-semibold'>{t("tab.stage")}</span>
                </button>
              )}
              <TablatureSettingsButton onOpen={() => setIsSettingsOpen(true)} />
              <TablatureZoomControl
                zoom={zoom}
                resetTo={fitZoom}
                onChange={handleZoomChange}
              />
            </div>
            )}
            {!stage && <TablatureResizeHandle height={height} onChange={setHeight} onReset={clearHeight} />}
          </div>
          </div>
        </div>
      )}

      <TablatureSettingsDialog
        // The stage has no key to it, and no room.
        open={isSettingsOpen && !stage}
        onOpenChange={setIsSettingsOpen}
        besideTab
      />
    </div>
  );
});
