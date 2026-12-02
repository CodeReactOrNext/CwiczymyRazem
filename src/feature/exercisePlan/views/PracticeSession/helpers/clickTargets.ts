import { isWithinReach, shapeTargets } from "feature/exercisePlan/intervals/intervalShapes";
import { getNotePositionsInRange } from "feature/exercisePlan/scales/fretboardMapper";
import { NOTES } from "utils/audio/noteUtils";

/** A single answerable cell on the neck diagram. */
export interface ClickTarget {
  string: number;
  fret: number;
}

/** Stable identity of a cell — the key both click hunts track "found" positions by. */
export const clickTargetKey = (p: ClickTarget) => `${p.string}-${p.fret}`;

/**
 * Every valid (string, fret) position of `note` inside the exercise's window,
 * optionally narrowed to a set of strings (1 = high e … 6 = low E). Empty for a
 * note name the app doesn't recognise.
 */
export function computeClickTargets(
  note: string,
  startFret: number,
  endFret: number,
  strings?: number[],
): ClickTarget[] {
  const pitchClass = NOTES.indexOf(note);
  if (pitchClass < 0) return [];
  return getNotePositionsInRange(pitchClass, startFret, endFret, strings).map((p) => ({
    string: p.string,
    fret: p.fret,
  }));
}

// How far from the root an interval answer may sit, and the exact-shape rule
// itself, live with the rest of the interval geometry (intervals/intervalShapes):
// the drills' window picking and the click grading must agree on them.
export { INTERVAL_REACH_FRETS, INTERVAL_REACH_STRINGS, isWithinReach } from "feature/exercisePlan/intervals/intervalShapes";

/**
 * Every cell of the window inside the hand span around `anchor` — the answer's
 * shape included, but so is everything else around it, so this reveals the area
 * in play without giving the note away. Drawn on the board as the reach zone.
 */
export function reachZoneKeys(
  anchor: ClickTarget,
  startFret: number,
  endFret: number,
  strings?: number[],
): string[] {
  const keys: string[] = [];
  for (let string = 1; string <= 6; string++) {
    if (strings && !strings.includes(string)) continue;
    for (let fret = Math.max(0, startFret); fret <= endFret; fret++) {
      if (isWithinReach({ string, fret }, anchor)) keys.push(clickTargetKey({ string, fret }));
    }
  }
  return keys;
}

/**
 * The round's answer, for a board that shows it after the time ran out: the
 * shape from the root the player placed, or else from the root whose shape sits
 * closest to it. Null when no root in the window has the interval above it.
 */
export function revealInterval(
  anchor: ClickTarget | null,
  roots: ClickTarget[],
  semitones: number,
  startFret: number,
  endFret: number,
  strings?: number[],
): { root: ClickTarget; target: ClickTarget } | null {
  const distance = ({ root, target }: { root: ClickTarget; target: ClickTarget }) =>
    Math.abs(root.fret - target.fret) + Math.abs(root.string - target.string);
  const pairs = (anchor ? [anchor] : roots).flatMap((root) =>
    shapeTargets(root, semitones, { startFret, endFret }, strings).map((target) => ({ root, target })),
  );
  return pairs.reduce<(typeof pairs)[number] | null>(
    (best, pair) => (!best || distance(pair) < distance(best) ? pair : best),
    null,
  );
}

/** Multiplier the next find is worth once `n` positions are already found. */
export function multiplierForFoundCount(n: number): number {
  return Math.min(8, Math.floor(n / 5) + 1);
}

/**
 * Escalating score for finding `n` positions — the same curve as the mic-based
 * hunts: every 5 finds bumps the multiplier, capped at 8×.
 */
export function scoreForFoundCount(n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) total += 100 * multiplierForFoundCount(i);
  return total;
}
