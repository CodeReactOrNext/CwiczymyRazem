import { BASS_TUNINGS, GUITAR_TUNINGS, SEVEN_STRING_TUNINGS } from "utils/audio/tunings";
import { describe, expect, it } from "vitest";

import {
  advanceStartNoteHold,
  centsFromOpenString,
  initialStartNoteHold,
  isStartNoteHeld,
  openAStringHz,
  START_NOTE_ARM_MS,
  START_NOTE_HOLD_MS,
  type StartNoteHold,
  startNoteProgress,
} from "./startNoteHold";

const FRAME = 16;

/** Feeds the same reading for `ms`, frame by frame. */
const feed = (state: StartNoteHold, cents: number | null, ms: number) => {
  let next = state;
  for (let t = 0; t < ms; t += FRAME) next = advanceStartNoteHold(next, cents, FRAME);
  return next;
};

const armed = () => feed(initialStartNoteHold(), null, START_NOTE_ARM_MS + FRAME);

describe("openAStringHz", () => {
  const byId = (list: typeof GUITAR_TUNINGS, id: string) => list.find((t) => t.id === id)!;

  it("is A2 on a guitar in standard", () => {
    expect(openAStringHz(byId(GUITAR_TUNINGS, "standard"))).toBeCloseTo(110, 1);
  });

  it("follows the tuning down", () => {
    // Half step down: the 5th string is Ab2.
    expect(openAStringHz(byId(GUITAR_TUNINGS, "half-step-down"))).toBeCloseTo(103.83, 1);
    // Drop D leaves the A string alone.
    expect(openAStringHz(byId(GUITAR_TUNINGS, "drop-d"))).toBeCloseTo(110, 1);
  });

  it("is still the 5th string on a seven-string", () => {
    expect(openAStringHz(byId(SEVEN_STRING_TUNINGS, "seven-standard"))).toBeCloseTo(110, 1);
  });

  it("is A1 on a bass, four strings or five", () => {
    expect(openAStringHz(byId(BASS_TUNINGS, "bass-standard"))).toBeCloseTo(55, 1);
    expect(openAStringHz(byId(BASS_TUNINGS, "bass-5-standard"))).toBeCloseTo(55, 1);
  });
});

describe("centsFromOpenString", () => {
  it("reads the string an octave up as the string", () => {
    expect(centsFromOpenString(220, 110)).toBeCloseTo(0, 5);
    expect(centsFromOpenString(110, 110)).toBeCloseTo(0, 5);
  });

  it("keeps the sign of a flat or sharp string", () => {
    expect(centsFromOpenString(109, 110)).toBeLessThan(0);
    expect(centsFromOpenString(111, 110)).toBeGreaterThan(0);
  });

  it("puts other strings far off", () => {
    expect(Math.abs(centsFromOpenString(82.41, 110))).toBeGreaterThan(400); // low E
    expect(Math.abs(centsFromOpenString(146.83, 110))).toBeGreaterThan(400); // D
  });
});

describe("advanceStartNoteHold", () => {
  it("does nothing before it is armed", () => {
    // The key just came up with the string still ringing from the run.
    const state = feed(initialStartNoteHold(), 0, 3000);
    expect(state.armed).toBe(false);
    expect(startNoteProgress(state)).toBe(0);
  });

  it("arms after a quiet half second", () => {
    expect(feed(initialStartNoteHold(), null, START_NOTE_ARM_MS - 2 * FRAME).armed).toBe(false);
    expect(armed().armed).toBe(true);
  });

  it("arms while other notes are played", () => {
    expect(feed(initialStartNoteHold(), 700, START_NOTE_ARM_MS + FRAME).armed).toBe(true);
  });

  it("presses once the string has rung long enough", () => {
    const halfway = feed(armed(), 5, START_NOTE_HOLD_MS / 2);
    expect(startNoteProgress(halfway)).toBeGreaterThan(0.4);
    expect(isStartNoteHeld(halfway)).toBe(false);

    expect(isStartNoteHeld(feed(halfway, 5, START_NOTE_HOLD_MS / 2 + FRAME))).toBe(true);
  });

  it("forgives a string a little out of tune", () => {
    expect(isStartNoteHeld(feed(armed(), 35, START_NOTE_HOLD_MS + FRAME))).toBe(true);
  });

  it("ignores other notes", () => {
    expect(startNoteProgress(feed(armed(), 500, 3000))).toBe(0);
  });

  it("gives progress back faster than it was earned", () => {
    const filled = feed(armed(), 0, 400);
    const after = feed(filled, 500, 160);
    expect(startNoteProgress(after)).toBeLessThan(startNoteProgress(filled));
    expect(after.heldMs).toBeLessThanOrEqual(filled.heldMs - 160);
  });

  it("rides out a short gap in the reading, not a long one", () => {
    const filled = feed(armed(), 0, 400);
    expect(feed(filled, null, 200).heldMs).toBe(filled.heldMs);
    expect(feed(filled, null, 600).heldMs).toBe(0);
  });

  it("isn't fooled by one stray reading", () => {
    let state = feed(armed(), 0, 400);
    state = advanceStartNoteHold(state, 900, FRAME);
    state = feed(state, 0, START_NOTE_HOLD_MS - 400 + 3 * FRAME);
    expect(isStartNoteHeld(state)).toBe(true);
  });
});
