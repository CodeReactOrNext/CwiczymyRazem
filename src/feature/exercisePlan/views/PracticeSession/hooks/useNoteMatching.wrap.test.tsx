// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { minorPentatonicOpenPositionExercise } from "feature/exercisePlan/data/exerises/beginnerTechnique/beginnerTechnique";
import type { AudioRefs } from "hooks/useAudioAnalyzer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useNoteMatching } from "./useNoteMatching";

// Drives the real matcher through two passes of "Minor Pentatonic — Open
// Position E" at 120 BPM: 24 quarter notes a pass, up the scale and back down,
// so every pass ends — and the next one starts — on the low E open string.
// The player picks every note on the beat; the detector reports its pitch some
// time after the attack, the way the DSP does.

const BPM = 120;
const BEAT_MS = 60000 / BPM;
const T0 = 1_000_000;
const FRAME_MS = 10;
const OPEN_STRING_HZ = [0, 329.63, 246.94, 196.0, 146.83, 110.0, 82.41];
const tab = minorPentatonicOpenPositionExercise.tablature!;
const pass = tab.flatMap((m) => m.beats.map((b) => OPEN_STRING_HZ[b.notes[0].string] * 2 ** (b.notes[0].fret / 12)));
const PASS_NOTES = pass.length;
/** Two passes and the first note of the third: two wraps. */
const PLAYED = 2 * PASS_NOTES + 1;

interface Player {
  /** How long after note `i`'s attack its pitch reaches the matcher. */
  pitchDelayMs: (i: number) => number;
  /** Notes the player leaves out: no attack, no pitch. */
  skipped?: ReadonlySet<number>;
}

function play({ pitchDelayMs, skipped = new Set() }: Player) {
  const audioRefs = {
    frequencyRef: { current: 0 }, volumeRef: { current: 0 }, rawVolumeRef: { current: 0 },
    lastOnsetTimeRef: { current: 0 }, lastTickTimeRef: { current: 0 }, confidenceRef: { current: 0.9 },
    noiseFloorRef: { current: 0 }, noteEventsRef: { current: [] }, lastAttackMsRef: { current: 0 },
  } as unknown as AudioRefs;

  let now = T0;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(nextFrame, cb); return nextFrame++; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames.delete(id); });

  const { result } = renderHook(() => useNoteMatching({
    isPlaying: true, startTime: T0, effectiveBpm: BPM, rawBpm: BPM,
    activeTablature: tab, isMicEnabled: true, currentExerciseIndex: 0,
    speedMultiplier: 1, getLatencyMs: () => 0, audioRefs,
    getAdjustedTargetFreq: (_: number, f: number) => f, scoringFocus: "timing",
  }));

  /** The pitch sounding at `ms`: the latest played note whose pitch is through. */
  const pitchAt = (ms: number): number => {
    for (let i = Math.min(PLAYED - 1, Math.floor(ms / BEAT_MS)); i >= 0; i--) {
      if (skipped.has(i)) continue;
      if (ms >= i * BEAT_MS + pitchDelayMs(i)) return pass[i % PASS_NOTES];
    }
    return 0;
  };

  // A note's window is over well within a beat and a half of its end.
  const endMs = PLAYED * BEAT_MS + BEAT_MS / 2;
  while (now - T0 < endMs) {
    act(() => {
      now += FRAME_MS;
      const ms = now - T0;
      const freq = ms < PLAYED * BEAT_MS + 300 ? pitchAt(ms) : 0;
      audioRefs.frequencyRef.current = freq;
      audioRefs.rawVolumeRef.current = freq > 0 ? 0.3 : 0;
      const i = Math.floor(ms / BEAT_MS);
      const onset = i * BEAT_MS;
      if (i < PLAYED && !skipped.has(i) && onset < ms && onset >= ms - FRAME_MS) {
        audioRefs.lastOnsetTimeRef.current = T0 + onset + 20;
        audioRefs.lastTickTimeRef.current = T0 + onset + 20;
        audioRefs.lastAttackMsRef!.current = T0 + onset;
      }
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((cb) => cb(now));
    });
  }
  return result.current.sessionStats!;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const isPassEnd = (i: number) => i % PASS_NOTES === PASS_NOTES - 1;

describe("useNoteMatching — the last note of a pass, across the wrap", () => {
  it("counts every note of a clean run when pitch comes through on time", () => {
    expect(play({ pitchDelayMs: () => 105 })).toEqual({ hits: PLAYED, misses: 0 });
  });

  it("still counts a last note whose pitch only comes through after the tab wrapped", () => {
    // 450 ms after a beat-long note's attack is past the wrap, inside its late window.
    const stats = play({ pitchDelayMs: (i) => (isPassEnd(i) ? 450 : 105) });
    expect(stats).toEqual({ hits: PLAYED, misses: 0 });
  });

  it("counts a last note that was never played as a miss", () => {
    // The next pass opens on the same low E, and like any note followed by its
    // own pitch the last one would take that attack — so both are left out.
    const stats = play({ pitchDelayMs: () => 105, skipped: new Set([PASS_NOTES - 1, PASS_NOTES]) });
    expect(stats).toEqual({ hits: PLAYED - 2, misses: 2 });
  });
});
