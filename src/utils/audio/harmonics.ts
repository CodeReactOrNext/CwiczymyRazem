import { getCentsDistance } from "./noteUtils";

/** Values of a tab note's `harmonicType` (0 / undefined = an ordinary note). */
export const HARMONIC_TYPE = {
  natural: 1,
  artificial: 2,
  tapped: 3,
  pinch: 4,
  semi: 5,
} as const;

/** Natural harmonic → semitones above the OPEN string, by the fret it is touched at. */
const NATURAL_HARMONIC_SEMITONES: Record<number, number> = {
  12: 12,
  7: 19,
  19: 19,
  5: 24,
  24: 24,
  4: 28,
  9: 28,
  16: 28,
  3: 31,
};

/** An artificial or tapped harmonic is touched twelve frets above the fretted note. */
const TOUCHED_HARMONIC_SEMITONES = 12;

interface HarmonicNote {
  fret: number;
  harmonicType?: number;
}

/**
 * Semitones between the pitch a tab note is written at (its string and fret)
 * and the pitch that actually sounds. 0 for an ordinary note.
 *
 * A tab shows where the finger goes, which for a harmonic is not the note that
 * rings: a natural harmonic at the 7th fret sounds an octave and a fifth above
 * the open string, at the 5th two octaves above it. Everything that listens for
 * a note or plays it adds this to the written pitch — a note's `midiNote`, where
 * it has one, is the written pitch too.
 *
 * A pinch (or semi) harmonic brings out whichever overtone the thumb happens to
 * catch, so it has no one pitch: it stays at the fretted note here and is
 * matched with matchesOvertone instead (see soundsAtAnyOvertone).
 */
export function harmonicShift(note: HarmonicNote): number {
  switch (note.harmonicType) {
    case HARMONIC_TYPE.natural: {
      const aboveOpen = NATURAL_HARMONIC_SEMITONES[note.fret];
      return aboveOpen === undefined ? 0 : aboveOpen - note.fret;
    }
    case HARMONIC_TYPE.artificial:
    case HARMONIC_TYPE.tapped:
      return TOUCHED_HARMONIC_SEMITONES;
    default:
      return 0;
  }
}

/** True for the harmonics whose overtone can't be known ahead — pinch and semi. */
export function soundsAtAnyOvertone(harmonicType: number | undefined): boolean {
  return harmonicType === HARMONIC_TYPE.pinch || harmonicType === HARMONIC_TYPE.semi;
}

/** Highest overtone a pinch harmonic is looked for at (three octaves up). */
const MAX_OVERTONE = 8;

/**
 * Is `detectedFreq` the fretted note `fundamentalFreq` or one of its overtones?
 * Only for notes that soundsAtAnyOvertone: between ordinary notes these ratios
 * are everywhere on a guitar, and accepting them would credit wrong notes.
 */
export function matchesOvertone(detectedFreq: number, fundamentalFreq: number, toleranceCents: number): boolean {
  if (detectedFreq <= 20 || fundamentalFreq <= 0) return false;
  for (let overtone = 1; overtone <= MAX_OVERTONE; overtone++) {
    if (Math.abs(getCentsDistance(detectedFreq, fundamentalFreq * overtone)) <= toleranceCents) return true;
  }
  return false;
}
