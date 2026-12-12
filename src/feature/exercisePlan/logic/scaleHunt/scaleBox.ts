import { NOTES } from "utils/audio/noteUtils";

export type ScaleHuntScale = "minor_pentatonic" | "major_pentatonic";
export type ScaleHuntBox = 1 | 2 | 3 | 4 | 5;

export const SCALE_HUNT_SCALES: readonly ScaleHuntScale[] = ["minor_pentatonic", "major_pentatonic"];
export const SCALE_HUNT_BOXES: readonly ScaleHuntBox[] = [1, 2, 3, 4, 5];

/** Semitones above the root. */
const SCALE_STEPS: Record<ScaleHuntScale, readonly number[]> = {
  minor_pentatonic: [0, 3, 5, 7, 10],
  major_pentatonic: [0, 2, 4, 7, 9],
};

/** Open strings in standard tuning, string 1 (high e) … string 6 (low E). */
const OPEN_MIDI = [64, 59, 55, 50, 45, 40] as const;
const LOW_E_MIDI = 40;
/** A pentatonic box is two notes on every string. */
const NOTES_PER_STRING = 2;
const BOX_SIZE = NOTES_PER_STRING * OPEN_MIDI.length;
/**
 * Lowest fret a box may start on, on the low E string. A box can reach one fret
 * below its start on the middle strings, so from fret 3 nothing ever needs an
 * open string: a box that would start lower moves up the octave instead.
 */
const LOWEST_START_FRET = 3;

export interface ScaleBoxNote {
  /** "string-fret", the neck diagram's cell key. */
  key: string;
  /** 1 = high e … 6 = low E. */
  string: number;
  fret: number;
  midi: number;
  name: string;
  isRoot: boolean;
  /** Place in the box by pitch: 0 is the lowest note, on the low E string. */
  pitchIndex: number;
}

/**
 * The notes of one pentatonic box, lowest first.
 *
 * Box 1 starts on the root on the low E string, Box 2 on the next note of the
 * scale and so on, which is how the boxes are taught. From there each string
 * takes the next two notes of the scale going up, so every note of the box is
 * one pitch at one spot and the shape comes out the same as the teacher's.
 */
export function buildScaleBox(scale: ScaleHuntScale, root: string, box: ScaleHuntBox): ScaleBoxNote[] {
  const rootIndex = NOTES.indexOf(root);
  if (rootIndex < 0) return [];
  const pitchClasses = SCALE_STEPS[scale].map((step) => (rootIndex + step) % 12);

  let startFret = (pitchClasses[box - 1] - (LOW_E_MIDI % 12) + 12) % 12;
  if (startFret < LOWEST_START_FRET) startFret += 12;

  const notes: ScaleBoxNote[] = [];
  for (let midi = LOW_E_MIDI + startFret; notes.length < BOX_SIZE; midi++) {
    if (!pitchClasses.includes(midi % 12)) continue;
    const pitchIndex = notes.length;
    const string = OPEN_MIDI.length - Math.floor(pitchIndex / NOTES_PER_STRING);
    const fret = midi - OPEN_MIDI[string - 1];
    notes.push({
      key: `${string}-${fret}`,
      string,
      fret,
      midi,
      name: NOTES[midi % 12],
      isRoot: midi % 12 === rootIndex,
      pitchIndex,
    });
  }
  return notes;
}

/** The frets a box spans, for the neck's window. */
export function scaleBoxFrets(notes: readonly ScaleBoxNote[]): { startFret: number; endFret: number } {
  const frets = notes.map((note) => note.fret);
  return { startFret: Math.min(...frets), endFret: Math.max(...frets) };
}
