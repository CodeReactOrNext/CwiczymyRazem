import { getNotePositionsInRange } from "feature/exercisePlan/scales/fretboardMapper";
import { NOTES } from "utils/audio/noteUtils";

import { semitonesBetween } from "./intervalDefinitions";
import type { NeckCell } from "./intervalShapes";
import { shapeTargets } from "./intervalShapes";

/** A slice of the neck an interval round is confined to, frets inclusive. */
export interface FretWindow {
  startFret: number;
  endFret: number;
}

/** Frets 0–12: what a round falls back to when no narrow window fits it. */
export const WHOLE_NECK_WINDOW: FretWindow = { startFret: 0, endFret: 12 };

/** The highest fret a window may reach — the same ceiling as every other drill. */
const NECK_END = 12;

/** How many shapes a root given by the game has to offer, at most. */
const GIVEN_ROOT_SHAPES = 2;

/** Every position of `note` on `strings` between two frets, as plain cells. */
function cellsOf(note: string, span: FretWindow, strings?: readonly number[]): NeckCell[] {
  const pitchClass = NOTES.indexOf(note);
  if (pitchClass < 0) return [];
  return getNotePositionsInRange(pitchClass, span.startFret, span.endFret, strings).map(({ string, fret }) => ({
    string,
    fret,
  }));
}

/**
 * Whether the interval can be played inside `window` as a real shape: some root
 * in it has the note exactly that interval higher within a hand's reach, also in
 * it. A window holding both note names, but only as a jump across four strings
 * or with the answer below the root, does not count.
 */
export function windowFitsInterval(
  window: FretWindow,
  root: string,
  target: string,
  strings?: readonly number[],
): boolean {
  const semitones = semitonesBetween(root, target);
  if (semitones <= 0) return false;
  return cellsOf(root, window, strings).some((cell) => shapeTargets(cell, semitones, window, strings).length > 0);
}

/** Every `width`-fret window inside frets 0–12 that fits the round. */
export function intervalWindows(
  root: string,
  target: string,
  width: number,
  strings?: readonly number[],
): FretWindow[] {
  const windows: FretWindow[] = [];
  for (let start = 0; start + width - 1 <= NECK_END; start++) {
    const window = { startFret: start, endFret: start + width - 1 };
    if (windowFitsInterval(window, root, target, strings)) windows.push(window);
  }
  return windows;
}

/**
 * A random narrow window for one round, so every question sends the player to a
 * different part of the neck instead of letting them answer from the one spot
 * they know best. Avoids repeating the previous round's window when another
 * fits, and only falls back to the whole neck if no window of that width does.
 */
export function pickIntervalWindow(
  root: string,
  target: string,
  width: number,
  strings?: readonly number[],
  previous?: FretWindow,
): FretWindow {
  const fitting = intervalWindows(root, target, width, strings);
  if (fitting.length === 0) return WHOLE_NECK_WINDOW;
  const fresh = fitting.filter((window) => window.startFret !== previous?.startFret);
  const pool = fresh.length > 0 ? fresh : fitting;
  return pool[Math.floor(Math.random() * pool.length)];
}

export interface GivenRoot {
  /** Where the game puts the root for the player. */
  anchor: NeckCell;
  /** The round's window: holds the root and every shape of the interval above it. */
  window: FretWindow;
}

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

/**
 * A root the game places on the neck itself, for the drills where the player
 * only clicks the interval. It is always one the interval can be answered from
 * with either of its shapes (two for most intervals, one for the 4th and the
 * 7ths), and the window is drawn around all of them, so whichever shape the
 * player learned is on the board. Avoids the previous round's spot when another
 * one fits. Null when no root of that note fits `width` frets at all.
 */
export function pickGivenRoot(
  root: string,
  target: string,
  width: number,
  strings?: readonly number[],
  previous?: NeckCell | null,
): GivenRoot | null {
  const semitones = semitonesBetween(root, target);
  if (semitones <= 0) return null;

  const options = cellsOf(root, WHOLE_NECK_WINDOW, strings)
    .map((cell) => {
      const shapes = shapeTargets(cell, semitones, WHOLE_NECK_WINDOW, strings);
      const frets = [cell.fret, ...shapes.map((shape) => shape.fret)];
      return { cell, shapes: shapes.length, low: Math.min(...frets), high: Math.max(...frets) };
    })
    .filter((option) => option.shapes > 0 && option.high - option.low + 1 <= width);
  if (options.length === 0) return null;

  // How many shapes the interval usually has, read off a root away from the G–B
  // pair, where the tuning bends the shapes. Some roots on the D and G strings
  // reach a third shape across that pair; insisting on it would park every
  // round of the 4th there.
  const usual = shapeTargets({ string: 6, fret: 5 }, semitones, WHOLE_NECK_WINDOW, strings).length;
  const most = Math.max(...options.map((option) => option.shapes));
  const wanted = Math.min(GIVEN_ROOT_SHAPES, most, usual > 0 ? usual : most);
  const full = options.filter((option) => option.shapes >= wanted);
  const fresh = full.filter((option) => option.cell.string !== previous?.string || option.cell.fret !== previous?.fret);
  const chosen = pick(fresh.length > 0 ? fresh : full);

  // Any start that keeps the root and its shapes inside a window of this width.
  const firstStart = Math.max(0, chosen.high - width + 1);
  const lastStart = Math.min(chosen.low, NECK_END - width + 1);
  const start = firstStart + Math.floor(Math.random() * (lastStart - firstStart + 1));
  return { anchor: chosen.cell, window: { startFret: start, endFret: start + width - 1 } };
}
