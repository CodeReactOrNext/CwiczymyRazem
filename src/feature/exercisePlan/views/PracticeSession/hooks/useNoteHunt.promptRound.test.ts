// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import type { DetectedNoteEvent } from "hooks/guitarBufferProcessor";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isPromptAnswered, useNoteHunt } from "./useNoteHunt";

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

const F2 = 41; // low E, 1st fret
const F3 = 53; // A string, 8th fret
const F5 = 77; // high e, 13th fret

/**
 * One Interval Hunt round, "D · Minor 3rd ↑" (answer F), with the note `midi`
 * played into the mic, then the next question put up. `window` is the round's
 * lit frets, or undefined where the window is only a hint (anyOctave).
 */
function playRound(midi: number, window: [number, number] | undefined) {
  const frequencyRef = { current: 0 };
  const volumeRef = { current: 0 };
  const { result, rerender } = renderHook(
    ({ target, question }: { target: string; question: string }) =>
      useNoteHunt(target, frequencyRef, volumeRef, true, window, undefined, 0, true, question, "run", true),
    { initialProps: { target: "F", question: "D|Minor 3rd" } },
  );
  frequencyRef.current = hz(midi);
  volumeRef.current = 0.5;
  act(() => { vi.advanceTimersByTime(300); });
  const heard = result.current.state;

  frequencyRef.current = 0;
  volumeRef.current = 0;
  rerender({ target: "G", question: "E|Minor 3rd" });
  act(() => { vi.advanceTimersByTime(100); });
  return { heard, next: result.current.state };
}

describe("Interval Hunt round", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
    });
  });
  afterEach(() => vi.useRealTimers());

  it("is answered by the note inside the lit frets", () => {
    const { heard, next } = playRound(F3, [5, 8]);
    expect(isPromptAnswered(heard)).toBe(true);
    expect(next.rounds).toEqual({ solved: 1, presented: 2 });
  });

  // Feedback #76: the round used to end on this one, as if answered, while the
  // grade counted it as a miss.
  it.each([["below", F2], ["above", F5]])("is not answered by the right note %s the window", (_where, midi) => {
    const { heard, next } = playRound(midi, [5, 8]);
    expect(heard.isMatch).toBe(true);
    expect(isPromptAnswered(heard)).toBe(false);
    expect(next.rounds).toEqual({ solved: 0, presented: 2 });
  });

  it.each([["F2", F2], ["F3", F3], ["F5", F5]])("takes %s when the window is only a hint", (_note, midi) => {
    const { heard, next } = playRound(midi, undefined);
    expect(isPromptAnswered(heard)).toBe(true);
    expect(next.rounds).toEqual({ solved: 1, presented: 2 });
  });
});

/**
 * The Interval Hunts' stricter answer. A round "D · Minor 3rd ↑" (answer F, or
 * whatever `target` says), any octave, with attacks fed the way the detector
 * hands them out: a struck note's onset and the pitch it turned out to have.
 */
function strictHunt(target = "F", question = "D|Minor 3rd") {
  const frequencyRef = { current: 0 };
  const volumeRef = { current: 0 };
  const noteEventsRef = { current: [] as DetectedNoteEvent[] };
  const strict = { noteEventsRef };
  const { result, rerender } = renderHook(
    (round: { target: string; question: string }) =>
      useNoteHunt(round.target, frequencyRef, volumeRef, true, undefined, undefined, 0, true, round.question, "run", true, 1, strict),
    { initialProps: { target, question } },
  );
  /** What the readout hears from now on; null is silence. */
  const sound = (midi: number | null, cents = 0) => {
    frequencyRef.current = midi === null ? 0 : hz(midi + cents / 100);
    volumeRef.current = midi === null ? 0 : 0.5;
  };
  /** A picked note: an attack with its pitch, and the readout on it. */
  const strike = (midi: number, cents = 0) => {
    noteEventsRef.current.push({ onsetMs: Date.now(), pitchHz: hz(midi + cents / 100), peakVolume: 0.5 });
    sound(midi, cents);
  };
  const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const answered = () => isPromptAnswered(result.current.state);
  return { rerender, sound, strike, wait, answered };
}

const B2 = 47;
const D_SHARP3 = 51; // B2's major 3rd, four frets up
const D_SHARP5 = 75; // B2's 5th harmonic

describe("Interval Hunt's strict answer", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
    });
  });
  afterEach(() => vi.useRealTimers());

  it("takes a picked answer once it has held", () => {
    const hunt = strictHunt();
    hunt.strike(F3);
    hunt.wait(80);
    expect(hunt.answered()).toBe(false);
    hunt.wait(220);
    expect(hunt.answered()).toBe(true);
  });

  it("ignores a blip shorter than the hold", () => {
    const hunt = strictHunt();
    hunt.strike(F3);
    hunt.wait(100);
    hunt.sound(null);
    hunt.wait(400);
    expect(hunt.answered()).toBe(false);
  });

  it("takes the note up to 40 cents off, not further", () => {
    const close = strictHunt();
    close.strike(F3, 35);
    close.wait(300);
    expect(close.answered()).toBe(true);
    cleanup();

    const far = strictHunt();
    far.strike(F3, 45);
    far.wait(500);
    expect(far.answered()).toBe(false);
  });

  it("is not answered by the last round's note still ringing, until it is played again", () => {
    const hunt = strictHunt("F", "D|Minor 3rd");
    hunt.strike(F3);
    hunt.wait(300);
    expect(hunt.answered()).toBe(true);

    // C · Perfect 4th lands on F too. The F is still ringing; nobody played it.
    hunt.rerender({ target: "F", question: "C|Perfect 4th" });
    hunt.wait(600);
    expect(hunt.answered()).toBe(false);

    hunt.strike(F3);
    hunt.wait(300);
    expect(hunt.answered()).toBe(true);
  });

  it("is not answered by the root's overtone", () => {
    const hunt = strictHunt("D#", "B|Major 3rd");
    hunt.strike(B2);
    // The readout catches the 5th harmonic of the root it was struck on.
    hunt.sound(D_SHARP5);
    hunt.wait(600);
    expect(hunt.answered()).toBe(false);
  });

  it("takes the answer hammered on from a ringing root", () => {
    const hunt = strictHunt("D#", "B|Major 3rd");
    hunt.strike(B2);
    hunt.wait(500);
    hunt.sound(D_SHARP3);
    hunt.wait(300);
    expect(hunt.answered()).toBe(true);
  });
});
