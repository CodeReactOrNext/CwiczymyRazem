// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Exercise } from "../../../types/exercise.types";
import { useSessionControls } from "./useSessionControls";

const fireKeyDown = (init: KeyboardEventInit) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
};

const buildOptions = (overrides: Partial<Exercise> = {}) => {
  const metronome = {
    isPlaying: false,
    startMetronome: vi.fn(),
    stopMetronome: vi.fn(),
    restartMetronome: vi.fn(),
    bpm: 100,
    setBpm: vi.fn(),
    minBpm: 40,
    maxBpm: 208,
    handleSetRecommendedBpm: vi.fn(),
  };

  const currentExercise = { id: "ex-1", title: "Exercise", ...overrides } as Exercise;

  return {
    metronome,
    options: {
      isPlaying: false,
      stopTimer: vi.fn(),
      startTimer: vi.fn(),
      resetTimer: vi.fn(),
      metronome,
      currentExercise,
      currentExerciseIndex: 1,
      isLastExercise: false,
      jumpToExercise: vi.fn(),
      handleNextExercise: vi.fn(),
      restartFullSession: vi.fn(),
      isMicEnabled: false,
      closeAudio: vi.fn(),
      updateMicPersistence: vi.fn(),
      isAudioMuted: false,
      setIsAudioMuted: vi.fn(),
      speedMultiplier: 1,
      setSpeedMultiplier: vi.fn(),
      setEarTrainingScore: vi.fn(),
      setIsRiddleGuessed: vi.fn(),
      handleRevealRiddle: vi.fn(),
      saveCurrentScores: vi.fn().mockResolvedValue(undefined),
      noteMatchingHandle: { current: null },
      loopsCompletedRef: { current: 0 },
      tabRestartKey: 0,
      setTabRestartKey: vi.fn(),
    },
  };
};

describe("useSessionControls — tempo hotkeys", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bumps the tempo by +1/-1 bpm on ArrowUp/ArrowDown when the exercise has a metronome", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "ArrowUp" });
    expect(metronome.setBpm).toHaveBeenLastCalledWith(101);

    fireKeyDown({ key: "ArrowDown" });
    expect(metronome.setBpm).toHaveBeenLastCalledWith(99);
  });

  it("bumps the tempo by +5/-5 bpm on Shift+ArrowUp/ArrowDown", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "ArrowUp", shiftKey: true });
    expect(metronome.setBpm).toHaveBeenLastCalledWith(105);

    fireKeyDown({ key: "ArrowDown", shiftKey: true });
    expect(metronome.setBpm).toHaveBeenLastCalledWith(95);
  });

  it("clamps the tempo to minBpm/maxBpm", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    metronome.bpm = 207;
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "ArrowUp", shiftKey: true });
    expect(metronome.setBpm).toHaveBeenLastCalledWith(208);
  });

  it("resets to the recommended tempo on Enter", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "Enter" });
    expect(metronome.handleSetRecommendedBpm).toHaveBeenCalledTimes(1);
  });

  it("ignores tempo hotkeys when the exercise has no metronome", () => {
    const { metronome, options } = buildOptions();
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "ArrowUp" });
    fireKeyDown({ key: "Enter" });
    expect(metronome.setBpm).not.toHaveBeenCalled();
    expect(metronome.handleSetRecommendedBpm).not.toHaveBeenCalled();
  });

  it("navigates exercises on J/K instead of arrow keys", async () => {
    const { options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "k" });
    expect(options.jumpToExercise).toHaveBeenCalledWith(0);

    fireKeyDown({ key: "j" });
    await vi.waitFor(() => expect(options.handleNextExercise).toHaveBeenCalled());
  });

  it("saves scores on Next only for an exercise that was played out", async () => {
    const { options } = buildOptions();
    let playedOut = false;
    const { result } = renderHook(() =>
      useSessionControls({ ...options, isCurrentExercisePlayedOut: () => playedOut }),
    );

    await result.current.handleNextExerciseClick();
    expect(options.saveCurrentScores).not.toHaveBeenCalled();
    expect(options.handleNextExercise).toHaveBeenCalledTimes(1);

    playedOut = true;
    await result.current.handleNextExerciseClick();
    expect(options.saveCurrentScores).toHaveBeenCalledTimes(1);
    expect(options.handleNextExercise).toHaveBeenCalledTimes(2);
  });

  it("ignores ArrowLeft/ArrowRight for exercise navigation", () => {
    const { options } = buildOptions({ metronomeSpeed: { min: 40, max: 208, recommended: 100 } } as any);
    renderHook(() => useSessionControls(options));

    fireKeyDown({ key: "ArrowLeft" });
    fireKeyDown({ key: "ArrowRight" });

    expect(options.jumpToExercise).not.toHaveBeenCalled();
    expect(options.handleNextExercise).not.toHaveBeenCalled();
  });
});

describe("useSessionControls — guitar toggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("remembers the guitar over a backing apart from the guitar on its own", () => {
    const { options } = buildOptions();
    const { result, rerender } = renderHook((props: { hasBacking: boolean }) =>
      useSessionControls({ ...options, isAudioMuted: true, hasBacking: props.hasBacking }), { initialProps: { hasBacking: true } });

    result.current.handleAudioToggle();
    expect(options.setIsAudioMuted).toHaveBeenLastCalledWith(false);
    expect(localStorage.getItem("guitar_playback_with_backing")).toBe("true");
    expect(localStorage.getItem("guitar_playback_enabled")).toBeNull();

    rerender({ hasBacking: false });
    result.current.handleAudioToggle();
    expect(localStorage.getItem("guitar_playback_enabled")).toBe("true");
  });
});

describe("useSessionControls — practice again", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the metronome back to the top, so Start doesn't resume where the last run's time ran out", () => {
    const { metronome, options } = buildOptions();
    const { result } = renderHook(() => useSessionControls(options));

    result.current.handleRestartFullSession();

    expect(metronome.restartMetronome).toHaveBeenCalledTimes(1);
    expect(options.restartFullSession).toHaveBeenCalledTimes(1);
    expect(metronome.stopMetronome).not.toHaveBeenCalled();
  });
});

describe("useSessionControls — a held start", () => {
  const metronomeSpeed = { min: 40, max: 208, recommended: 100 };

  it("counts in only once what it plays to is ready", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed } as any);
    const held: (() => void)[] = [];
    const startHold = { hold: (start: () => void) => { held.push(start); }, cancel: () => false };
    const { result } = renderHook(() => useSessionControls({ ...options, startHold }));

    result.current.handleToggleTimer();
    expect(metronome.startMetronome).not.toHaveBeenCalled();
    expect(options.startTimer).not.toHaveBeenCalled();

    held[0]();
    expect(metronome.startMetronome).toHaveBeenCalledTimes(1);
    expect(options.startTimer).toHaveBeenCalledTimes(1);
  });

  it("takes a second press for a change of mind", () => {
    const { metronome, options } = buildOptions({ metronomeSpeed } as any);
    const startHold = { hold: vi.fn(), cancel: () => true };
    const { result } = renderHook(() => useSessionControls({ ...options, startHold }));

    result.current.handleToggleTimer();
    expect(startHold.hold).not.toHaveBeenCalled();
    expect(metronome.startMetronome).not.toHaveBeenCalled();
  });
});
