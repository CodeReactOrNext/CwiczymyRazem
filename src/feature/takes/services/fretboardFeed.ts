/**
 * The fretboard a camera take draws, as the session saw it moment by moment.
 *
 * The session writes what its neck shows on every animation frame
 * (TakeFretboardFeed); the take reads it back a fixed time later, when the
 * sound of that moment reaches its mix. A short history is all it needs.
 */
import type { FretMark, NeckRange } from "../utils/fretboardMarks";

export interface FretboardSnapshot {
  /** When the session showed it, on the wall clock. */
  atMs: number;
  marks: FretMark[];
}

/** Longer than any take holds its picture back. */
const HISTORY_MS = 3000;

let history: FretboardSnapshot[] = [];
let range: NeckRange | null = null;

export function pushFretboardSnapshot(snapshot: FretboardSnapshot): void {
  const last = history[history.length - 1];
  // A clock that stepped back (the system time was set) starts the history over.
  if (last && snapshot.atMs < last.atMs) history = [];
  history.push(snapshot);
  const cutoff = snapshot.atMs - HISTORY_MS;
  let drop = 0;
  while (drop < history.length - 1 && history[drop].atMs < cutoff) drop++;
  if (drop > 0) history = history.slice(drop);
}

/** What the session showed at `wallMs`: the last snapshot taken by then. */
export function fretboardSnapshotAt(wallMs: number): FretboardSnapshot | null {
  let lo = 0;
  let hi = history.length - 1;
  let found: FretboardSnapshot | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (history[mid].atMs <= wallMs) {
      found = history[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** The frets the session's tab spans, set by the session while it feeds. */
export function setFretboardRange(next: NeckRange | null): void {
  range = next;
}

export function fretboardRange(): NeckRange | null {
  return range;
}

export function clearFretboardFeed(): void {
  history = [];
}
