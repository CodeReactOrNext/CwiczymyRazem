import type {
  TablatureBeat,
  TablatureMeasure,
  TablatureNote,
  TiedNote,
} from "feature/exercisePlan/types/exercise.types";

import type { TabSelection } from "./tabSelection";
import {
  isBeatInSelection,
  normalizeSelection,
  selectionBeatRefs,
} from "./tabSelection";

/**
 * Ties: a note held on through the beats after it instead of being picked
 * again, often over a bar line. They live on the beat (TablatureBeat.ties),
 * apart from its notes, so everything that reads notes as attacks keeps
 * reading only attacks.
 */

/** Whether a beat is silent: nothing picked and nothing held on into it. */
export const isRestBeat = (
  beat: Pick<TablatureBeat, "notes" | "ties">,
): boolean => beat.notes.length === 0 && !beat.ties?.length;

/** The beat with these ties, and without the field when there are none. */
export function withTies(
  beat: TablatureBeat,
  ties: readonly TiedNote[],
): TablatureBeat {
  const { ties: _old, ...rest } = beat;
  return ties.length > 0 ? { ...rest, ties: [...ties] } : rest;
}

/** Strings ringing once a beat is over, with the fret each rings on. A muted
 *  note has no pitch to hold. */
function ringingAfter(beat: TablatureBeat): Map<number, number> {
  const ringing = new Map<number, number>();
  for (const tie of beat.ties ?? []) ringing.set(tie.string, tie.fret);
  for (const note of beat.notes) {
    if (!note.isDead) ringing.set(note.string, note.fret);
  }
  return ringing;
}

/**
 * Walks every beat in playing order with the strings still ringing from the
 * beat before, and lets `edit` replace it. Measures and beats it leaves alone
 * stay identity-equal, so the editor only re-renders what changed — and when
 * nothing changed the very same array comes back.
 */
function mapBeatsInOrder(
  measures: TablatureMeasure[],
  edit: (
    beat: TablatureBeat,
    ringing: ReadonlyMap<number, number>,
    measureIdx: number,
    beatIdx: number,
  ) => TablatureBeat,
): TablatureMeasure[] {
  let ringing = new Map<number, number>();
  let changed = false;
  const next = measures.map((measure, measureIdx) => {
    let measureChanged = false;
    const beats = measure.beats.map((beat, beatIdx) => {
      const edited = edit(beat, ringing, measureIdx, beatIdx);
      ringing = ringingAfter(edited);
      if (edited !== beat) measureChanged = true;
      return edited;
    });
    if (!measureChanged) return measure;
    changed = true;
    return { ...measure, beats };
  });
  return changed ? next : measures;
}

/**
 * How much longer each picked note sounds than its own beat: the length of the
 * beats it is tied through. `lengths[i]` is beat i's length in whatever unit the
 * caller counts in — quarter notes by default, warped beats for the playback.
 * Notes that aren't held on are left out.
 */
export function tiedLengths(
  beats: readonly TablatureBeat[],
  lengths: readonly number[] = beats.map((beat) => beat.duration),
): Map<TablatureNote, number> {
  const held = new Map<TablatureNote, number>();
  let ringing = new Map<number, TablatureNote>();
  beats.forEach((beat, i) => {
    const next = new Map<number, TablatureNote>();
    for (const tie of beat.ties ?? []) {
      const note = ringing.get(tie.string);
      if (!note) continue;
      held.set(note, (held.get(note) ?? 0) + (lengths[i] ?? 0));
      next.set(tie.string, note);
    }
    for (const note of beat.notes) next.set(note.string, note);
    ringing = next;
  });
  return held;
}

/**
 * Puts every tie on the fret it holds and drops the ones holding nothing — what
 * an edit leaves behind when it re-frets, moves or deletes the note before a
 * tie. A tie gives way to a note picked on its own string.
 */
export function settleTies(measures: TablatureMeasure[]): TablatureMeasure[] {
  return mapBeatsInOrder(measures, (beat, ringing) => {
    if (!beat.ties) return beat;
    const picked = new Set(beat.notes.map((note) => note.string));
    const ties: TiedNote[] = [];
    for (const tie of beat.ties) {
      const fret = ringing.get(tie.string);
      if (
        fret === undefined ||
        picked.has(tie.string) ||
        ties.some((kept) => kept.string === tie.string)
      )
        continue;
      ties.push(fret === tie.fret ? tie : { string: tie.string, fret });
    }
    const same =
      ties.length === beat.ties.length &&
      ties.every((tie, i) => tie === beat.ties![i]);
    return same && ties.length > 0 ? beat : withTies(beat, ties);
  });
}

/** How many ties the selection covers — what lights the Tie button. */
export function countSelectedTies(
  measures: TablatureMeasure[],
  selection: TabSelection | null,
): number {
  if (!selection) return 0;
  const { firstString, lastString } = normalizeSelection(selection);
  return selectionBeatRefs(measures, selection).reduce(
    (total, ref) =>
      total +
      (measures[ref.measureIdx].beats[ref.beatIdx].ties ?? []).filter(
        (tie) => tie.string - 1 >= firstString && tie.string - 1 <= lastString,
      ).length,
    0,
  );
}

/**
 * The Tie button. A selection holding ties loses them — the cells go back to
 * what they were before, empty. Otherwise every selected cell that can hold
 * the note before it on its string does: an empty cell, or the same fret
 * picked again. A dragged block's first beat keeps its notes — dragging from a
 * note over the cells after it means "hold this one through there" — while a
 * single beat ties on to whatever rings before it.
 *
 * Returns the very same array when there was nothing to tie.
 */
export function toggleTiesInSelection(
  measures: TablatureMeasure[],
  selection: TabSelection | null,
): TablatureMeasure[] {
  if (!selection) return measures;
  const { firstString, lastString } = normalizeSelection(selection);
  const inRange = (string: number) =>
    string - 1 >= firstString && string - 1 <= lastString;
  const refs = selectionBeatRefs(measures, selection);
  if (refs.length === 0) return measures;

  if (countSelectedTies(measures, selection) > 0) {
    return mapBeatsInOrder(measures, (beat, _ringing, measureIdx, beatIdx) => {
      if (!beat.ties || !isBeatInSelection(selection, measureIdx, beatIdx))
        return beat;
      const kept = beat.ties.filter((tie) => !inRange(tie.string));
      return kept.length === beat.ties.length ? beat : withTies(beat, kept);
    });
  }

  const first = refs[0];
  const isBlock = refs.length > 1;
  return mapBeatsInOrder(measures, (beat, ringing, measureIdx, beatIdx) => {
    if (!isBeatInSelection(selection, measureIdx, beatIdx)) return beat;
    const keepsNotes =
      isBlock && measureIdx === first.measureIdx && beatIdx === first.beatIdx;
    let notes = beat.notes;
    const ties = [...(beat.ties ?? [])];
    for (const [string, fret] of ringing) {
      if (!inRange(string) || ties.some((tie) => tie.string === string))
        continue;
      const note = notes.find((n) => n.string === string);
      if (note && (keepsNotes || note.isDead || note.fret !== fret)) continue;
      if (note) notes = notes.filter((n) => n !== note);
      ties.push({ string, fret });
    }
    if (ties.length === (beat.ties?.length ?? 0)) return beat;
    ties.sort((a, b) => a.string - b.string);
    return withTies({ ...beat, notes }, ties);
  });
}

/**
 * The ties of a beat pasted into the editor as code: only well-formed ones,
 * one per string. Undefined when there are none, so the beat stays without the
 * field.
 */
export function importedTies(raw: unknown): { ties?: TiedNote[] } {
  if (!Array.isArray(raw)) return {};
  const ties: TiedNote[] = [];
  for (const entry of raw) {
    const string = Number(entry?.string);
    const fret = Number(entry?.fret);
    if (
      !Number.isInteger(string) ||
      string < 1 ||
      !Number.isInteger(fret) ||
      fret < 0
    )
      continue;
    if (ties.some((tie) => tie.string === string)) continue;
    ties.push({ string, fret });
  }
  return ties.length > 0 ? { ties } : {};
}
