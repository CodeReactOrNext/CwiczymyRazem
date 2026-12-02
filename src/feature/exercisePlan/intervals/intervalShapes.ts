import { STANDARD_OPEN_STRING_MIDI } from "utils/audio/noteUtils";

/** One cell of the neck diagram: string 1 = high e … 6 = low E, fret 0 = open. */
export interface NeckCell {
  string: number;
  fret: number;
}

/** A run of frets, both ends inclusive. */
export interface FretSpan {
  startFret: number;
  endFret: number;
}

// How far from the root an interval answer may sit: a hand's stretch, not the
// whole neck. The interval drills ask for the interval FROM one root, so the
// answer has to be a shape reachable without moving position.
export const INTERVAL_REACH_FRETS = 4;
export const INTERVAL_REACH_STRINGS = 2;

/** Whether `cell` sits inside the hand span around `anchor`. */
export function isWithinReach(cell: NeckCell, anchor: NeckCell): boolean {
  return (
    Math.abs(cell.fret - anchor.fret) <= INTERVAL_REACH_FRETS &&
    Math.abs(cell.string - anchor.string) <= INTERVAL_REACH_STRINGS
  );
}

/** MIDI pitch a cell sounds in standard tuning, or -1 off the six strings. */
export function cellMidi(cell: NeckCell): number {
  const open = STANDARD_OPEN_STRING_MIDI[cell.string];
  return open === undefined || cell.string > 6 ? -1 : open + cell.fret;
}

/**
 * Every cell that is exactly `semitones` above `root`, within a hand's reach of
 * it, inside `span` and on `strings`. That exact pitch only: the same note name
 * an octave higher (three strings up at the same fret) or below the root is a
 * different interval, even though it shares the name.
 *
 * For most intervals this is two shapes, e.g. a minor 3rd is three frets up the
 * same string or one string higher and two frets back; for the 4th and the two
 * 7ths it is one. Empty when the root sits where the shape runs off `span`.
 */
export function shapeTargets(
  root: NeckCell,
  semitones: number,
  span: FretSpan,
  strings?: readonly number[],
): NeckCell[] {
  const rootMidi = cellMidi(root);
  if (rootMidi < 0 || semitones <= 0) return [];
  const want = rootMidi + semitones;
  const cells: NeckCell[] = [];
  for (let string = 1; string <= 6; string++) {
    if (strings && !strings.includes(string)) continue;
    const fret = want - STANDARD_OPEN_STRING_MIDI[string];
    if (fret < Math.max(0, span.startFret) || fret > span.endFret) continue;
    const cell = { string, fret };
    if (isWithinReach(cell, root)) cells.push(cell);
  }
  return cells;
}
