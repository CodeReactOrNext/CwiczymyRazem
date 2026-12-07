import { toAlphaTabClickVolume } from "feature/exercisePlan/components/Metronome/utils/alphaTabClickVolume";
import type { MutableRefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAlphaTabPlayer } from "../../../hooks/useAlphaTabPlayer";
import { useExamBackingAudio } from "../../../hooks/useExamBackingAudio";
import type { AudioTrackConfig } from "../../../hooks/useTablatureAudio";
import { useTablatureAudio } from "../../../hooks/useTablatureAudio";
import type { BackingTrack } from "../../../types/exercise.types";
import type { TablatureMeasure } from "../../../types/exercise.types";
import { loadGlobalTrackVolume, saveGlobalTrackVolume } from "../helpers/practiceSessionSettings";
import { useTabPlayUntilStore } from "./tabPlayUntilStore";

interface UseSessionAudioOptions {
  activeTablature:         TablatureMeasure[] | undefined;
  dynamicBackingTracks:    BackingTrack[] | undefined;
  effectiveRawGpFile:      File | undefined;
  isAudioMuted:            boolean;
  isAudioPlaying:          boolean;
  effectiveBpm:            number;
  /** Overall boost on top of every track's own volume (1 = normal, up to 2 = +100%). */
  masterVolume:            number;
  currentExerciseId:       string;
  selectedGpTrackIdx:      number;
  tabRepeatCount:          number;
  loopsCompletedRef:       MutableRefObject<number>;
  isMetronomeMuted:        boolean;
  /** Session metronome level (0..1). AlphaTab owns the only audible click during GP
   *  playback, so the volume slider has to reach it or it moves nothing. */
  metronomeVolume:         number;
  showAlphaTabScore:       boolean;
  examMode:                boolean;
  examBacking:             { url: string } | undefined;
  metronomeAudioContext:   AudioContext | null | undefined;
  metronomeStartTime:      number | null;
  metronomeAudioStartTime: number | null;
  stopMetronome:           () => void;
  stopTimer:               () => void;
  setHasPlayedRiddleOnce:  (v: boolean) => void;
  /** Ear-training riddles: hand the floor back to the player after a single pass. */
  autoStopAfterFirstLoop?: boolean;
  onAlphaTabAudioContextReady: (ctx: AudioContext) => void;
  /** The hidden GP player has just started the tab over — note matching re-anchors on it. */
  onAlphaTabLoopRestart?:  () => void;
  /** Incremented on explicit restarts so AlphaTab resets to beat 0 instead of resuming. */
  tabRestartKey:           number;
  /** One-shot GP-audio seek target (in beats) owned by the metronome; keeps AlphaTab aligned with bar-click seeks. */
  pendingSeekBeatRef?:     MutableRefObject<number | null>;
  /** Per-string semitone offset from standard tuning, applied to the custom (non-GP) synth so the
   *  background guitar matches the player's chosen tuning. */
  tuningOffsets?:          readonly number[];
  /** Semitones the Guitar Pro file's own playback is moved by, so the band stays in
   *  the key of a player tuned higher or lower than the file (see useGuitarTuning). */
  gpTransposeSemitones?:   number;
  /** The player is on bass: the main track sounds as one, and only it takes their tuning. */
  isBass?:                 boolean;
  /** A boss fight's boss is enraged: the generated backing's band plays harder. */
  bandRage?:               boolean;
}

export function useSessionAudio({
  activeTablature, dynamicBackingTracks, effectiveRawGpFile,
  isAudioMuted, isAudioPlaying, effectiveBpm, masterVolume,
  currentExerciseId, selectedGpTrackIdx, tabRepeatCount, loopsCompletedRef,
  isMetronomeMuted, metronomeVolume, showAlphaTabScore, examMode, examBacking,
  metronomeAudioContext, metronomeStartTime, metronomeAudioStartTime,
  stopMetronome, stopTimer, setHasPlayedRiddleOnce, autoStopAfterFirstLoop,
  onAlphaTabAudioContextReady, onAlphaTabLoopRestart, tabRestartKey, pendingSeekBeatRef, tuningOffsets, gpTransposeSemitones = 0, isBass = false, bandRage = false,
}: UseSessionAudioOptions) {
  // ── Track configs ──────────────────────────────────────────────────────────

  const [trackConfigs, setTrackConfigs] = useState<Record<string, { volume: number; isMuted: boolean }>>({});

  useEffect(() => {
    const configs: Record<string, { volume: number; isMuted: boolean }> = {
      main: { volume: loadGlobalTrackVolume("main") ?? 1.0, isMuted: isAudioMuted },
    };
    if (dynamicBackingTracks) {
      const backingVolume = loadGlobalTrackVolume("backing") ?? 0.8;
      dynamicBackingTracks.forEach(track => {
        configs[track.id] = { volume: backingVolume, isMuted: false };
      });
    }
    setTrackConfigs(configs);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExerciseId, selectedGpTrackIdx]);

  // Keep main track mute in sync with global toggle. Dragging the fader to zero mutes
  // and stores that zero, so turning the guitar back on has to bring its level back too.
  useEffect(() => {
    setTrackConfigs(prev => ({
      ...prev,
      main: {
        ...prev.main,
        volume: !isAudioMuted && prev.main?.volume === 0 ? 1 : prev.main?.volume,
        isMuted: isAudioMuted,
      },
    }));
  }, [isAudioMuted]);

  // Track volume is a device-wide preference — persist it so the next exercise (or
  // session) starts at the same level instead of resetting to the hardcoded default.
  useEffect(() => {
    if (trackConfigs.main) saveGlobalTrackVolume("main", trackConfigs.main.volume);
    const backingTrack = Object.entries(trackConfigs).find(([id]) => id !== "main");
    if (backingTrack) saveGlobalTrackVolume("backing", backingTrack[1].volume);
  }, [trackConfigs]);

  const audioTracks = useMemo((): AudioTrackConfig[] => {
    const tracks: AudioTrackConfig[] = [{
      id: "main", name: "Główny Instrument",
      measures:  activeTablature || [],
      volume:    trackConfigs.main?.volume ?? 1,
      isMuted:   trackConfigs.main?.isMuted ?? isAudioMuted,
      trackType: isBass ? "bass" : "guitar", pan: 0,
      // A bass's offsets only make sense on its own strings — see the shared
      // `tuningOffsets` below, which then stays off the backing guitars.
      ...(isBass && { tuningOffsets }),
    }];
    if (dynamicBackingTracks) {
      dynamicBackingTracks.forEach(track => {
        tracks.push({
          id: track.id, name: track.name, measures: track.measures,
          volume:    trackConfigs[track.id]?.volume ?? 0.8,
          isMuted:   trackConfigs[track.id]?.isMuted ?? false,
          trackType: track.trackType, pan: track.pan, generated: track.generated,
          bandStyle: track.bandStyle,
        });
      });
    }
    return tracks;
  }, [activeTablature, dynamicBackingTracks, trackConfigs, isAudioMuted, isBass, tuningOffsets]);

  // ── AlphaTab loop anchor (re-sync cursor on every loop restart) ────────────

  const [alphaTabLoopAnchor, setAlphaTabLoopAnchor] = useState<number | null>(null);
  const [gpAudioActive,      setGpAudioActive]      = useState(false);

  const metronomeAudioContextRef = useRef(metronomeAudioContext);
  metronomeAudioContextRef.current = metronomeAudioContext;
  // A new function every render is fine — the player's listener reads it from here.
  const onAlphaTabLoopRestartRef = useRef(onAlphaTabLoopRestart);
  useEffect(() => { onAlphaTabLoopRestartRef.current = onAlphaTabLoopRestart; }, [onAlphaTabLoopRestart]);

  useEffect(() => { setGpAudioActive(!!effectiveRawGpFile && isAudioPlaying); }, [effectiveRawGpFile, isAudioPlaying]);
  // The notation view pauses this player too, and it resumes on the metronome grid.
  useEffect(() => { if (!isAudioPlaying || showAlphaTabScore) setAlphaTabLoopAnchor(null); }, [isAudioPlaying, showAlphaTabScore]);

  const effectiveAudioStartTime = alphaTabLoopAnchor ?? metronomeAudioStartTime;

  const alphaTabTrackConfigs  = useMemo(() =>
    Object.fromEntries(Object.entries(trackConfigs).map(([k, v]) => [k, { isMuted: v.isMuted, volume: v.volume }])),
  [trackConfigs]);

  const alphaTabBackingTrackIds = useMemo(() =>
    (dynamicBackingTracks ?? []).map(t => t.id),
  [dynamicBackingTracks]);

  // ── AlphaTab synthesizer (GP files) ───────────────────────────────────────

  const { isAudioReady: gpAudioReady } = useAlphaTabPlayer({
    rawGpFile:  effectiveRawGpFile ?? null,
    bpm:        effectiveBpm,
    isPlaying:  !!effectiveRawGpFile && isAudioPlaying && !showAlphaTabScore,
    startTime:  metronomeStartTime,
    onLoopComplete: () => { setHasPlayedRiddleOnce(true); },
    onLoopRestart:  useCallback(() => {
      const ctx = metronomeAudioContextRef.current;
      if (ctx) setAlphaTabLoopAnchor(ctx.currentTime);
      onAlphaTabLoopRestartRef.current?.();
    }, []),
    onAudioContextReady: useCallback((ctx: AudioContext) => {
      onAlphaTabAudioContextReady(ctx);
    }, [onAlphaTabAudioContextReady]),
    metronomeVolume: toAlphaTabClickVolume(metronomeVolume, isMetronomeMuted),
    masterVolume,
    trackConfigs:    alphaTabTrackConfigs,
    backingTrackIds: alphaTabBackingTrackIds,
    resetKey:        tabRestartKey,
    pendingSeekBeatRef,
    transposeSemitones: gpTransposeSemitones,
  });

  // ── Exam backing track ─────────────────────────────────────────────────────

  // Plays in the metronome's context on the tab's own anchor, once — the
  // exam's timer ends the exam, and the tab ends with the recording.
  const { durationSec: examBackingDurationSec } = useExamBackingAudio({
    url:            examBacking?.url ?? "",
    isPlaying:      isAudioPlaying,
    enabled:        !!(examMode && examBacking),
    audioContext:   metronomeAudioContext,
    audioStartTime: metronomeAudioStartTime,
  });

  // ── Custom synthesis (no GP file) ─────────────────────────────────────────

  useEffect(() => { loopsCompletedRef.current = 0; }, [currentExerciseId]);

  // Where the exercise's time leaves the tab (see tabPlayUntil.ts).
  const tabStopAtWarpedBeat = useTabPlayUntilStore(s => s.until?.warped ?? null);

  // Disabled whenever the AlphaTab score/notation view is shown — that view owns
  // its own synth (either the GP file's or a generated-alphaTex render of the same
  // tablature), so leaving this custom synth running too would double up the audio.
  const { soundfontsReady, schedulerTickRef: tabSchedulerTickRef } = useTablatureAudio({
    tracks:     audioTracks,
    bpm:        effectiveBpm,
    isPlaying:  !effectiveRawGpFile && !showAlphaTabScore && isAudioPlaying,
    startTime:  metronomeStartTime,
    onLoopComplete: () => {
      setHasPlayedRiddleOnce(true);
      // An ear-training riddle is a question, not a backing loop: it asks once and
      // then goes quiet. Looping forever meant the player had to stop playback by
      // hand before the mic would judge their answer at all (the matcher only
      // arms in silence — see useRiddleSequenceMatcher), which is the click-heavy
      // flow the exercise was reported for. Only the sound stops: the player is
      // still practising while working the answer out, so the clock keeps going.
      if (autoStopAfterFirstLoop) {
        stopMetronome();
        return;
      }
      if (tabRepeatCount > 0) {
        loopsCompletedRef.current += 1;
        if (loopsCompletedRef.current >= tabRepeatCount) {
          loopsCompletedRef.current = 0;
          stopMetronome();
          stopTimer();
        }
      }
    },
    audioContext:   metronomeAudioContext,
    audioStartTime: effectiveAudioStartTime,
    disabled:       !!effectiveRawGpFile || showAlphaTabScore,
    repeatCount:    tabRepeatCount,
    singlePass:     autoStopAfterFirstLoop,
    stopAtWarpedBeat: tabStopAtWarpedBeat,
    tuningOffsets:  isBass ? undefined : tuningOffsets,
    rage:           bandRage,
  });

  return useMemo(() => ({
    audioTracks, trackConfigs, setTrackConfigs,
    soundfontsReady, gpAudioActive, gpAudioReady, effectiveAudioStartTime,
    alphaTabTrackConfigs, backingTrackIds: alphaTabBackingTrackIds, tabSchedulerTickRef,
    examBackingDurationSec,
  }), [
    examBackingDurationSec,
    audioTracks, trackConfigs, soundfontsReady, gpAudioActive, gpAudioReady,
    effectiveAudioStartTime, alphaTabTrackConfigs, alphaTabBackingTrackIds
  ]);
}
