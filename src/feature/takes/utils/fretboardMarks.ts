/**
 * What the fretboard in a camera take shows at a given beat: the notes of the
 * tab around the cursor, each lit the way the run judged it.
 *
 * Notes are keyed exactly as the note matcher keys them
 * (`measure-beat-note`, see useNoteMatching), so its hit and miss marks can be
 * read straight off.
 */
import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";

export interface TabNoteSpan {
  key: string;
  /** 1 = high e … 6 = low E. */
  string: number;
  fret: number;
  /** In beats from the start of the tab. */
  start: number;
  end: number;
}

export interface FlatTab {
  notes: TabNoteSpan[];
  totalBeats: number;
}

export function flattenTab(measures: readonly TablatureMeasure[]): FlatTab {
  const notes: TabNoteSpan[] = [];
  let pos = 0;
  measures.forEach((measure, mIdx) => {
    measure.beats.forEach((beat, bIdx) => {
      beat.notes.forEach((note, nIdx) => {
        // A dead note has no fret to light; strings outside six have no line to sit on.
        if (note.isDead || note.fret < 0 || note.string < 1 || note.string > 6) return;
        notes.push({ key: `${mIdx}-${bIdx}-${nIdx}`, string: note.string, fret: note.fret, start: pos, end: pos + beat.duration });
      });
      pos += beat.duration;
    });
  });
  return { notes, totalBeats: pos };
}

/** The frets the neck spans: from `lo` (0 = the nut) to `hi`. */
export interface NeckRange {
  lo: number;
  hi: number;
}

/** Frets the neck always shows, so a riff in one position is not drawn as a close-up. */
const MIN_FRETS = 12;
const MAX_FRET = 24;

export function neckRange(notes: readonly Pick<TabNoteSpan, "fret">[]): NeckRange {
  if (notes.length === 0) return { lo: 0, hi: MIN_FRETS };
  let min = Infinity;
  let max = -Infinity;
  for (const { fret } of notes) {
    min = Math.min(min, fret);
    max = Math.max(max, fret);
  }
  // Near the nut the nut is the landmark; higher up, a fret below the lowest note.
  const lo = min <= 3 ? 0 : min - 1;
  const hi = Math.min(MAX_FRET, Math.max(lo + MIN_FRETS, max + 1));
  return { lo: Math.min(lo, Math.max(0, hi - MIN_FRETS)), hi };
}

export type FretMarkState = "hit" | "miss" | "open";
export type FretMarkPhase = "past" | "now" | "next";

export interface FretMark {
  string: number;
  fret: number;
  state: FretMarkState;
  phase: FretMarkPhase;
  /** 1 while it sounds, fading towards 0 after; 1 for what is coming. */
  alpha: number;
}

/** How long a played note stays on the neck, fading, in beats. */
export const PAST_BEATS = 1;
/** How far ahead a coming note is shown, in beats. */
export const NEXT_BEATS = 0.5;

/**
 * The marks at `beat` (beats into the current pass). The tab loops, so a note
 * just before the end is also just before the start.
 */
export function marksAt(
  beat: number,
  tab: FlatTab,
  hit: Readonly<Record<string, unknown>>,
  missed: Readonly<Record<string, unknown>>,
): FretMark[] {
  const { notes, totalBeats } = tab;
  if (totalBeats <= 0) return [];
  const marks: FretMark[] = [];
  for (const note of notes) {
    let start = note.start - beat;
    if (start < -totalBeats / 2) start += totalBeats;
    else if (start > totalBeats / 2) start -= totalBeats;
    const end = start + (note.end - note.start);

    let phase: FretMarkPhase;
    let alpha = 1;
    if (start <= 0 && end > 0) phase = "now";
    else if (end <= 0 && -end <= PAST_BEATS) {
      phase = "past";
      alpha = 1 + end / PAST_BEATS;
    } else if (start > 0 && start <= NEXT_BEATS) phase = "next";
    else continue;

    const state: FretMarkState = hit[note.key] ? "hit" : missed[note.key] ? "miss" : "open";
    marks.push({ string: note.string, fret: note.fret, state, phase, alpha });
  }
  // Drawn in this order, so what sounds now is never under what has faded.
  const order: Record<FretMarkPhase, number> = { next: 0, past: 1, now: 2 };
  return marks.sort((a, b) => order[a.phase] - order[b.phase]);
}
