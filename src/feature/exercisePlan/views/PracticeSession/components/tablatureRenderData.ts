import type { PickStroke, TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import { flagCountForCode, resolveNotatedDuration, TUPLET_DENOMINATORS } from "feature/exercisePlan/utils/notatedDuration";
import { isRestBeat } from "feature/exercisePlan/utils/tabTies";

import { buildTempoMap } from "../hooks/tempoBeatClock";
import { STRING_COUNT, stringRow } from "./tablatureStringRows";

export const STRING_SPACING = 32;
export const NOTE_RADIUS    = 11;
export const STAFF_TOP      = 62;
export const STRING_COLORS  = ["#f87171", "#fb923c", "#facc15", "#4ade80", "#60a5fa", "#c084fc"] as const;

export interface NoteRD {
  noteKey: string;
  /** 1-based string number (1 = the highest string). */
  string: number;
  noteY: number;
  fret: number;
  color: string;
  isAccented?: boolean;
  isHammerOn?: boolean;
  isPullOff?: boolean;
  isBend?: boolean;
  bendSemitones?: number;
  isPreBend?: boolean;
  isRelease?: boolean;
  isVibrato?: boolean;
  isTap?: boolean;
  dynamics?: number;
  isDead?: boolean;
  isGhost?: boolean;
  isPalmMute?: boolean;
  isLetRing?: boolean;
  isStaccato?: boolean;
  harmonicType?: number;
  slideIn?: number;
  slideOut?: number;
  /** Fretting-hand finger (1 = index … 4 = pinky). */
  finger?: number;
}

/** A note held on from the beat before (TablatureBeat.ties) — drawn as its tail running on. */
export interface TieRD {
  string: number;
  noteY: number;
  fret: number;
  color: string;
  /** The picked note it holds on, when that is known: its hit keeps the tie in colour. */
  originKey?: string;
  /** The tie stands at the start of a bar — held over the bar line, where tab writes the fret again in brackets. */
  opensBar: boolean;
}

export interface BeatRD {
  offsetX: number;
  duration: number;
  topNoteY: number;
  chordName?: string;
  beamRight: boolean;
  beamRight2: boolean;
  prevBeamRight: boolean;
  prevBeamRight2: boolean;
  notes: NoteRD[];
  ties: TieRD[];
  /** Nothing picked and nothing held on (utils/tabTies). */
  isRest: boolean;
  /** The beat's tuplet — its own, or inferred from a bare triplet length. */
  tuplet?: number;
  /** Written note value in quarters, before dots and tuplet (a triplet eighth is 0.5). */
  writtenDuration: number;
  dots: number;
  pickStroke?: PickStroke;
}

/** `beatIdx` — the bar's first beat in renderBeats, whose notes the digits would sit on. */
export interface TimeSigMarker { x: number; sig: [number, number]; beatIdx: number; }
export interface TupletGroup {
  x1: number;
  x2: number;
  num: number;
  /**
   * The first and the last beat's offset when one beam runs across exactly
   * the group's notes. The beam already shows which notes belong together, so
   * only the number goes over it, with no bracket.
   */
  beam?: { x1: number; x2: number };
}
export interface TempoPoint    { beatPos: number; ratio: number; }

export interface TablatureRenderData {
  totalBeats: number;
  renderBeats: BeatRD[];
  measureEndXs: number[];
  timeSigMarkers: TimeSigMarker[];
  tupletGroups: TupletGroup[];
  tempoMap: TempoPoint[];
  hasAccentedNotes: boolean;
  /** The notes differ in loudness, so it is worth drawing (see buildTablatureRenderData). */
  hasDynamics: boolean;
}

const EMPTY: TablatureRenderData = {
  totalBeats: 1, renderBeats: [], measureEndXs: [],
  timeSigMarkers: [], tupletGroups: [], tempoMap: [],
  hasAccentedNotes: false, hasDynamics: false,
};

/**
 * The board's render data for `measures`: every beat placed in beats from the
 * start, with each note's row and pill colour baked in. A plain function so it
 * also runs where React doesn't — the MCP tab preview bundles it.
 *
 * @param palette Per-string fret-pill colours (string 1 → 6). Omit to keep the
 *                default rainbow set; the practice session passes the palette
 *                chosen in the tablature settings.
 */
/** How far a note may end off a beat (in beats) and still close its beam group — rounded triplets. */
const BEAM_BREAK_TOLERANCE = 0.02;

/**
 * How long one beam group runs, in quarter notes: one beat, or a dotted quarter
 * in compound time (6/8, 9/8, 12/8). Irregular x/8 bars group by the quarter.
 */
export function beamGroupLength(sig: readonly [number, number]): number {
  const [count, unit] = sig;
  if (unit === 8) return count % 3 === 0 && count > 3 ? 1.5 : 1;
  return unit > 0 ? 4 / unit : 1;
}

export function buildTablatureRenderData(
  measures: TablatureMeasure[] | undefined,
  palette: readonly string[] = STRING_COLORS,
  /** Must match the worker's STRING_SPACING — it draws the gutter at the same rows. */
  stringSpacing: number = STRING_SPACING,
  /** Upside-down staff (low E on top). Must match the worker's own flag. */
  flipStrings: boolean = false,
  /** Lines on the staff — 4 for a bass tab. Must match the worker's own count. */
  stringCount: number = STRING_COUNT,
): TablatureRenderData {
  if (!measures) return EMPTY;

  let currentX = 0;
  const renderBeats: BeatRD[]       = [];
  const measureEndXs: number[]       = [];
  const timeSigMarkers: TimeSigMarker[] = [];
  const tupletGroups: TupletGroup[]  = [];
  let hasAccents = false;
  // The loudest and the quietest note; one that says nothing plays at full.
  let loudest = -Infinity, quietest = Infinity;
  let prevSig: [number, number] | null = null;
  // The picked note each string still rings from, for the ties after it.
  let ringingKeys = new Map<number, string>();
  // first / last: the group's beats in renderBeats.
  let activeTuplet: { num: number; x1: number; x2: number; span: number; first: number; last: number } | null = null;

  // One beam over the group's notes and nothing else: every note beams to the
  // next, no rest breaks it, and it neither comes in from the left nor runs on.
  const beamedAlone = (first: number, last: number) => {
    if (last <= first || renderBeats[first - 1]?.beamRight || renderBeats[last].beamRight) return false;
    for (let i = first; i <= last; i++) {
      if (renderBeats[i].isRest || (i < last && !renderBeats[i].beamRight)) return false;
    }
    return true;
  };

  const closeTuplet = () => {
    if (activeTuplet) {
      const { num, x1, x2, first, last } = activeTuplet;
      tupletGroups.push(beamedAlone(first, last)
        ? { num, x1, x2, beam: { x1: renderBeats[first].offsetX, x2: renderBeats[last].offsetX } }
        : { num, x1, x2 });
    }
    activeTuplet = null;
  };

  measures.forEach((measure, mIdx) => {
    const sig = measure.timeSignature;
    const written = measure.beats.map(beat => resolveNotatedDuration(beat.duration, beat.tuplet));
    if (!prevSig || prevSig[0] !== sig[0] || prevSig[1] !== sig[1]) {
      timeSigMarkers.push({ x: currentX, sig, beatIdx: renderBeats.length });
      prevSig = sig;
    }

    // Beams stop at every beat, so a bar of sixteenths reads as four groups of
    // "1 e & a" (the count under the tab) instead of one long rake.
    const measureStartX = currentX;
    const beamGroup = beamGroupLength(sig);

    measure.beats.forEach((beat, bIdx) => {
      const beatStartX  = currentX;
      const groupsDone  = (currentX + beat.duration - measureStartX) / beamGroup;
      const endsGroup   = Math.abs(groupsDone - Math.round(groupsDone)) < BEAM_BREAK_TOLERANCE;
      const { code, dots, tuplet } = written[bIdx];
      const flags      = flagCountForCode(code);
      const nextFlags  = bIdx + 1 < written.length ? flagCountForCode(written[bIdx + 1].code) : 0;

      const notes: NoteRD[] = beat.notes.map((note, nIdx) => {
        if (note.isAccented) hasAccents = true;
        loudest = Math.max(loudest, note.dynamics ?? 1);
        quietest = Math.min(quietest, note.dynamics ?? 1);
        return {
          noteKey:       `${mIdx}-${bIdx}-${nIdx}`,
          string:        note.string,
          noteY:         STAFF_TOP + stringRow(note.string, flipStrings, stringCount) * stringSpacing,
          fret:          note.fret,
          color:         palette[note.string - 1] ?? "#ffffff",
          isAccented:    note.isAccented,
          isHammerOn:    note.isHammerOn,
          isPullOff:     note.isPullOff,
          isBend:        note.isBend,
          bendSemitones: note.bendSemitones,
          isPreBend:     note.isPreBend,
          isRelease:     note.isRelease,
          isVibrato:     note.isVibrato,
          isTap:         note.isTap,
          dynamics:      note.dynamics,
          isDead:        note.isDead,
          isGhost:       note.isGhost,
          isPalmMute:    note.isPalmMute,
          isLetRing:     note.isLetRing,
          isStaccato:    note.isStaccato,
          harmonicType:  note.harmonicType,
          slideIn:       note.slideIn,
          slideOut:      note.slideOut,
          finger:        note.finger,
        };
      });

      const ringingNext = new Map<number, string>();
      const ties: TieRD[] = (beat.ties ?? []).map((tie) => {
        const originKey = ringingKeys.get(tie.string);
        if (originKey) ringingNext.set(tie.string, originKey);
        return {
          string:   tie.string,
          noteY:    STAFF_TOP + stringRow(tie.string, flipStrings, stringCount) * stringSpacing,
          fret:     tie.fret,
          color:    palette[tie.string - 1] ?? "#ffffff",
          originKey,
          opensBar: bIdx === 0,
        };
      });
      notes.forEach((note) => ringingNext.set(note.string, note.noteKey));
      ringingKeys = ringingNext;

      // Highest note = smallest row, which is the LOW E once the staff is
      // flipped — so this has to be picked by row, not by string number.
      const topRow = beat.notes.length > 0 ? Math.min(...beat.notes.map(n => stringRow(n.string, flipStrings, stringCount))) : 0;
      renderBeats.push({
        offsetX:        currentX,
        duration:       beat.duration,
        topNoteY:       STAFF_TOP + topRow * stringSpacing,
        chordName:      beat.chordName,
        // Beamed by the *written* value: a triplet eighth (sounding 1/3) carries one
        // beam like any eighth, and a dotted eighth beams to the sixteenth after it.
        beamRight:      flags >= 1 && nextFlags >= 1 && !endsGroup,
        beamRight2:     flags >= 2 && nextFlags >= 2 && !endsGroup,
        prevBeamRight:  false,
        prevBeamRight2: false,
        notes,
        ties,
        isRest: isRestBeat(beat),
        tuplet,
        writtenDuration: 4 / code,
        dots,
        pickStroke: beat.pickStroke,
      });
      currentX += beat.duration;

      if (tuplet !== undefined) {
        if (!activeTuplet || activeTuplet.num !== tuplet) {
          closeTuplet();
          // `num` notes of the written value fill the time of `denominator` of them —
          // one bracket per such group, not one across a whole bar of triplets.
          const span = (TUPLET_DENOMINATORS[tuplet] ?? tuplet) * (4 / code);
          const at = renderBeats.length - 1;
          activeTuplet = { num: tuplet, x1: beatStartX, x2: currentX, span, first: at, last: at };
        } else {
          activeTuplet.x2 = currentX;
          activeTuplet.last = renderBeats.length - 1;
        }
        if (activeTuplet.x2 - activeTuplet.x1 >= activeTuplet.span - 1e-2) closeTuplet();
      } else {
        closeTuplet();
      }
    });

    closeTuplet();
    measureEndXs.push(currentX);
  });

  for (let i = 1; i < renderBeats.length; i++) {
    renderBeats[i].prevBeamRight  = renderBeats[i - 1].beamRight;
    renderBeats[i].prevBeamRight2 = renderBeats[i - 1].beamRight2;
  }

  // The same map the note matcher judges on, so the cursor and the scoring agree.
  const tempoMap: TempoPoint[] = buildTempoMap(measures);

  // A tab played all at one level has no quiet notes, whatever that level is:
  // an imported file marks every note the same, and drawing each as a little
  // quiet left the whole board washed out.
  const hasDynamics = loudest > quietest;
  return { totalBeats: currentX, renderBeats, measureEndXs, timeSigMarkers, tupletGroups, tempoMap, hasAccentedNotes: hasAccents, hasDynamics };
}
