/**
 * Start by playing the open A string: the key that starts (or resumes, or
 * restarts) the run is pressed once the A string has rung for HOLD_MS in total.
 *
 * Two things keep it from going off by itself:
 * - It arms only after ARM_MS without the A string — the last note of a run,
 *   or the A the player paused on, is still ringing when the key comes up.
 * - A reading off the string takes progress back faster than it was earned,
 *   so a run of other notes passing through A doesn't add up to a press.
 */
import {
  getCentsDistance,
  midiToFrequency,
  STANDARD_OPEN_STRING_MIDI,
} from "utils/audio/noteUtils";
import type { GuitarTuningPreset } from "utils/audio/tunings";

/** How long the string has to ring before the key is pressed. */
export const START_NOTE_HOLD_MS = 800;
/** Within this many cents the reading counts as the string — tuning isn't graded here. */
export const START_NOTE_CENTS = 50;
/** Time without the string before it can start anything. */
export const START_NOTE_ARM_MS = 500;
/** A gap in the reading longer than this starts the hold over. */
export const START_NOTE_GAP_MS = 400;
/** Readings off the string take progress back this many times faster. */
const DECAY_RATE = 2;
/** How many recent readings the on-string decision is a median of. */
const SMOOTHING_READINGS = 5;

export interface StartNoteHold {
  /** Heard nothing of the string for ARM_MS since the key came up. */
  armed: boolean;
  /** Time without the string, while not armed yet. */
  quietMs: number;
  heldMs: number;
  silentMs: number;
  /** Most recent readings, in cents from the string, oldest first. */
  recent: number[];
}

export const initialStartNoteHold = (): StartNoteHold => ({
  armed: false,
  quietMs: 0,
  heldMs: 0,
  silentMs: 0,
  recent: [],
});

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** The guitar's 5th string, the bass's 3rd: A in standard, whatever the tuning makes of it. */
const A_STRING = { guitar: 5, bass: 3 } as const;

/** The open A string's pitch in the session's tuning. */
export function openAStringHz(tuning: Pick<GuitarTuningPreset, "instrument" | "offsets">): number {
  const string = A_STRING[tuning.instrument];
  return midiToFrequency(STANDARD_OPEN_STRING_MIDI[string] + (tuning.offsets[string - 1] ?? 0));
}

/**
 * Cents from the open string. The detector often reads a low string an octave
 * up (its 2nd harmonic), so a reading there counts as the string too.
 */
export function centsFromOpenString(frequency: number, targetHz: number): number {
  const fundamental = getCentsDistance(frequency, targetHz);
  const octaveUp = getCentsDistance(frequency, targetHz * 2);
  return Math.abs(octaveUp) < Math.abs(fundamental) ? octaveUp : fundamental;
}

/**
 * @param cents this frame's distance from the string, or null when nothing is heard
 * @param dtMs time since the previous frame
 */
export function advanceStartNoteHold(
  state: StartNoteHold,
  cents: number | null,
  dtMs: number,
): StartNoteHold {
  if (cents === null) {
    const silentMs = state.silentMs + dtMs;
    const quietMs = state.quietMs + dtMs;
    const isGap = silentMs >= START_NOTE_GAP_MS;
    return {
      armed: state.armed || quietMs >= START_NOTE_ARM_MS,
      quietMs,
      heldMs: isGap ? 0 : state.heldMs,
      silentMs,
      recent: isGap ? [] : state.recent,
    };
  }

  const recent = [...state.recent, cents].slice(-SMOOTHING_READINGS);
  const isOnString = Math.abs(median(recent)) <= START_NOTE_CENTS;

  if (!state.armed) {
    const quietMs = isOnString ? 0 : state.quietMs + dtMs;
    return {
      armed: quietMs >= START_NOTE_ARM_MS,
      quietMs,
      heldMs: 0,
      silentMs: 0,
      recent,
    };
  }

  const heldMs = isOnString
    ? Math.min(START_NOTE_HOLD_MS, state.heldMs + dtMs)
    : Math.max(0, state.heldMs - dtMs * DECAY_RATE);
  return { ...state, heldMs, silentMs: 0, recent };
}

/** 0–1, how far the key is filled. */
export const startNoteProgress = (state: StartNoteHold) =>
  state.heldMs / START_NOTE_HOLD_MS;

export const isStartNoteHeld = (state: StartNoteHold) =>
  state.heldMs >= START_NOTE_HOLD_MS;
