import type { GridUnit } from "feature/exercisePlan/components/Metronome/utils/accentPattern";
import { getCountInDurationMs } from "feature/exercisePlan/components/Metronome/utils/countInDuration";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import type { Exercise } from "../../../types/exercise.types";
import type { NoteMatchingHandle } from "../contexts/NoteMatchingContext";
import { saveGuitarPlaybackPreference } from "../helpers/guitarPlaybackPreference";

interface Metronome {
  isPlaying:              boolean;
  startMetronome:         () => void;
  stopMetronome:          () => void;
  restartMetronome:       () => void;
  bpm:                    number;
  setBpm:                 (bpm: number) => void;
  minBpm:                 number;
  maxBpm:                 number;
  handleSetRecommendedBpm: () => void;
  /** One entry per beat of the meter — its length is how many count-in beats play. */
  accentPattern?:         unknown[];
  /** What one accentPattern entry is worth — 8 halves the count-in tick. */
  gridUnit?:              GridUnit;
}

interface UseSessionControlsOptions {
  /** True while a full-screen surface over the session owns the keyboard. */
  shortcutsDisabled?:     boolean;
  isPlaying:              boolean;
  stopTimer:              () => void;
  startTimer:             (delayMs?: number) => void;
  resetTimer:             () => void;
  metronome:              Metronome;
  currentExercise:        Exercise;
  currentExerciseIndex:   number;
  isLastExercise:         boolean;
  jumpToExercise:         (idx: number) => void;
  handleNextExercise:     (resetTimer: () => void) => void;
  restartFullSession:     () => void;
  isMicEnabled:           boolean;
  closeAudio:             () => void;
  updateMicPersistence:   (enabled: boolean) => void;
  isAudioMuted:           boolean;
  setIsAudioMuted:        Dispatch<SetStateAction<boolean>>;
  /** A backing plays under the tab — the guitar toggle is remembered apart. */
  hasBacking?:            boolean;
  speedMultiplier:        number;
  setSpeedMultiplier:     (payload: number | ((prev: number) => number)) => void;
  setEarTrainingScore:    Dispatch<SetStateAction<number>>;
  setIsRiddleGuessed:     (v: boolean) => void;
  handleRevealRiddle:     () => void;
  saveCurrentScores:      () => Promise<void>;
  /** Moving on before the clock ran down is an early finish for that exercise:
   *  its scores are not saved. Left out, every exercise counts as played out. */
  isCurrentExercisePlayedOut?: () => boolean;
  /** Called once the session has moved on to the next exercise. */
  onMovedOn?:             () => void;
  noteMatchingHandle:     RefObject<NoteMatchingHandle | null>;
  loopsCompletedRef:      { current: number };
  tabRestartKey:          number;
  setTabRestartKey:       Dispatch<SetStateAction<number>>;
  /** Learn mode waits for the player instead of keeping time: Play runs the
   *  practice clock but starts no metronome. */
  learnMode?:             boolean;
  /** Holds a start until what it plays to is ready — a video that loads, or
   *  opens with an ad. `cancel` lets go of one and says whether there was one. */
  startHold?:             { hold: (start: () => void) => void; cancel: () => boolean } | null;
}

export function useSessionControls({
  isPlaying, stopTimer, startTimer, resetTimer, metronome,
  currentExercise, currentExerciseIndex, isLastExercise, jumpToExercise,
  handleNextExercise, restartFullSession,
  isMicEnabled, closeAudio, updateMicPersistence,
  isAudioMuted, setIsAudioMuted, hasBacking = false, speedMultiplier, setSpeedMultiplier,
  setEarTrainingScore, setIsRiddleGuessed, handleRevealRiddle,
  saveCurrentScores, isCurrentExercisePlayedOut, onMovedOn, noteMatchingHandle, loopsCompletedRef,
  tabRestartKey, setTabRestartKey,
  shortcutsDisabled = false,
  learnMode = false,
  startHold = null,
}: UseSessionControlsOptions) {
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  // Only these exercises start the metronome on Play, so only they get a count-in.
  const startsMetronome = !learnMode &&
    (!!currentExercise.metronomeSpeed || currentExercise.riddleConfig?.mode === "sequenceRepeat");

  // Practice time starts on the first real beat, not on the Play click — hold the
  // timer for as long as the count-in will take.
  const countInDelayMs = useCallback(() => (
    startsMetronome
      ? getCountInDurationMs(metronome.bpm * (speedMultiplier || 1))
      : 0
  ), [startsMetronome, metronome, speedMultiplier]);

  // Read at the moment the run starts: a held start may come many renders after the click.
  const beginRef = useRef(() => {});
  useEffect(() => {
    beginRef.current = () => {
      startTimer(countInDelayMs());
      if (startsMetronome) metronome.startMetronome();
    };
  }, [startTimer, countInDelayMs, startsMetronome, metronome]);
  const startRun = useCallback(() => {
    const begin = () => beginRef.current();
    if (startHold) startHold.hold(begin);
    else begin();
  }, [startHold]);

  const handleToggleTimer = useCallback(() => {
    if (isPlaying) {
      stopTimer(); metronome.stopMetronome();
      return;
    }
    // Pressed again while the start is held: the player changed their mind.
    if (startHold?.cancel()) return;
    startRun();
  }, [isPlaying, stopTimer, metronome, startHold, startRun]);

  const handleRestart = useCallback(() => {
    stopTimer(); metronome.restartMetronome(); resetTimer();
    loopsCompletedRef.current = 0;
    setTabRestartKey(prev => prev + 1);
    setEarTrainingScore(0);
    noteMatchingHandle.current?.resetGame();
    setTimeout(startRun, 100);
  }, [stopTimer, metronome, resetTimer, startRun, setEarTrainingScore, noteMatchingHandle]);

  // A one-exercise session (the exercise of the day) stays on index 0, so the
  // index-change reset never fires — the run's score has to be cleared here,
  // or the next run banks on top of the last one.
  // The metronome has to go back to the top too: a stopped metronome remembers
  // where it was paused, so Start after "Practice again" would otherwise pick
  // the tab up where the last run's time ran out, with the clock back at 0.
  const handleRestartFullSession = useCallback(() => {
    metronome.restartMetronome();
    restartFullSession(); setTabRestartKey(prev => prev + 1);
    loopsCompletedRef.current = 0;
    setEarTrainingScore(0);
    noteMatchingHandle.current?.resetGame();
  }, [metronome, restartFullSession, loopsCompletedRef, setEarTrainingScore, noteMatchingHandle]);

  const handleSpeedMultiplierChange = useCallback((value: number) => {
    setSpeedMultiplier((prev: number) => {
      if (value !== prev) {
        const wasMetronomePlaying = metronome.isPlaying;
        metronome.restartMetronome();
        setTabRestartKey(k => k + 1);
        if (wasMetronomePlaying) {
          setTimeout(() => {
            if (currentExercise.metronomeSpeed || currentExercise.riddleConfig?.mode === "sequenceRepeat") {
              metronome.startMetronome();
            }
          }, 100);
        }
      }
      return value;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metronome, currentExercise]);

  const handleNextExerciseClick = useCallback(async () => {
    // Read before stopTimer touches anything — the clock is what decides.
    const playedOut = isCurrentExercisePlayedOut?.() ?? true;
    stopTimer(); metronome.restartMetronome();
    if (playedOut) await saveCurrentScores();
    handleNextExercise(resetTimer);
    onMovedOn?.();
  }, [stopTimer, metronome, saveCurrentScores, isCurrentExercisePlayedOut, handleNextExercise, resetTimer, onMovedOn]);

  const handleMicToggle = useCallback(async () => {
    if (isMicEnabled) { closeAudio(); updateMicPersistence(false); }
    else              { updateMicPersistence(true); }
  }, [isMicEnabled, closeAudio, updateMicPersistence]);

  const handleAudioToggle = useCallback(() => {
    const newMuted = !isAudioMuted;
    setIsAudioMuted(newMuted);
    saveGuitarPlaybackPreference(!newMuted, hasBacking);
  }, [isAudioMuted, setIsAudioMuted, hasBacking]);

  const handleExerciseSelect = useCallback((idx: number) => {
    stopTimer(); metronome.restartMetronome(); jumpToExercise(idx);
  }, [stopTimer, metronome, jumpToExercise]);

  const handleEarTrainingGuessed = useCallback(() => {
    setEarTrainingScore(s => s + 1); setIsRiddleGuessed(true); handleRevealRiddle();
  }, [setEarTrainingScore, setIsRiddleGuessed, handleRevealRiddle]);

  const handleRepeatCountChange = useCallback(() => { loopsCompletedRef.current = 0; }, []);
  const handleNoteMatchingReset = useCallback(() => setEarTrainingScore(0), [setEarTrainingScore]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  // ↑ ↓ (and Shift+↑ Shift+↓) are reserved for tempo, with Enter resetting to
  // the exercise's recommended (baseline) tempo. Exercise navigation lives on
  // J/K (vim-style) instead, so the two groups never share a key. See
  // ShortcutsLegend for the full, user-facing list.

  const hasTempoControl = !!currentExercise.metronomeSpeed;

  const handleTempoStep = useCallback((delta: number) => {
    metronome.setBpm(Math.min(metronome.maxBpm, Math.max(metronome.minBpm, metronome.bpm + delta)));
  }, [metronome]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // A full-screen surface over the session owns the keyboard while it is up.
      // Space would otherwise start the metronome *behind* the alignment editor,
      // count-in and all, on top of whatever that screen does with the key.
      if (shortcutsDisabled) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // Space on a key of a dialog over the session presses that key.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      if (e.code === "Space") {
        e.preventDefault(); handleToggleTimer(); return;
      }
      if (e.key === "j" && !isLastExercise) handleNextExerciseClick();
      if (e.key === "k" && currentExerciseIndex > 0) {
        stopTimer(); metronome.restartMetronome(); jumpToExercise(currentExerciseIndex - 1);
      }
      if (!hasTempoControl) return;
      if (e.key === "ArrowUp") { e.preventDefault(); handleTempoStep(e.shiftKey ? 5 : 1); }
      if (e.key === "ArrowDown") { e.preventDefault(); handleTempoStep(e.shiftKey ? -5 : -1); }
      if (e.key === "Enter") { e.preventDefault(); metronome.handleSetRecommendedBpm(); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shortcutsDisabled, isLastExercise, currentExerciseIndex, handleToggleTimer, handleNextExerciseClick, stopTimer, metronome, jumpToExercise, hasTempoControl, handleTempoStep]);

  return useMemo(() => ({
    tabRestartKey, isPlayingRef,
    handleToggleTimer, handleRestart, handleRestartFullSession, handleSpeedMultiplierChange,
    handleNextExerciseClick, handleMicToggle, handleAudioToggle,
    handleExerciseSelect, handleEarTrainingGuessed, handleRepeatCountChange, handleNoteMatchingReset,
  }), [
    tabRestartKey, isPlayingRef,
    handleToggleTimer, handleRestart, handleRestartFullSession, handleSpeedMultiplierChange,
    handleNextExerciseClick, handleMicToggle, handleAudioToggle,
    handleExerciseSelect, handleEarTrainingGuessed, handleRepeatCountChange, handleNoteMatchingReset,
  ]);
}
