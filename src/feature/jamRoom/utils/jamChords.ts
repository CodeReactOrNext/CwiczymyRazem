import { parseChordSymbol } from "feature/autoBacking/harmonize";

/** Roots as the picker names them: the common spelling of each pitch. */
export const CHORD_ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

/** Chord types the picker offers — each one the band plays as written (harmonize.parseChordSymbol). */
export const CHORD_SUFFIXES = ["", "m", "7", "maj7", "m7", "m7b5", "dim", "dim7", "6", "9", "m9", "sus2", "sus4", "add9", "5", "aug"] as const;

export type ChordSuffix = (typeof CHORD_SUFFIXES)[number];

export const MIN_BARS = 1;
export const MAX_BARS = 32;
/** A bar holds a whole-bar chord or two half-bar ones. */
export const MAX_CHORDS_PER_BAR = 2;
export const MIN_BPM = 40;
export const MAX_BPM = 240;

/**
 * Progressions to start from, written in C and moved to the player's key.
 * Ids are translated (`jam:presets.<id>`).
 */
export const CHORD_PRESETS = [
  { id: "blues", bars: ["C7", "F7", "C7", "C7", "F7", "F7", "C7", "C7", "G7", "F7", "C7", "G7"] },
  { id: "minor_blues", bars: ["Cm7", "Cm7", "Cm7", "Cm7", "Fm7", "Fm7", "Cm7", "Cm7", "Ab7", "G7", "Cm7", "G7"] },
  { id: "two_five_one", bars: ["Dm7", "G7", "Cmaj7", "Cmaj7"] },
  { id: "minor_two_five_one", bars: ["Dm7b5", "G7", "Cm7", "Cm7"] },
  { id: "pop", bars: ["C", "G", "Am", "F"] },
  { id: "dorian_vamp", bars: ["Cm7", "F7"] },
  { id: "circle", bars: ["Dm7", "G7", "Cmaj7", "Fmaj7", "Bm7b5", "E7", "Am7", "Am7"] },
] as const satisfies readonly { id: string; bars: readonly string[] }[];

export type ChordPresetId = (typeof CHORD_PRESETS)[number]["id"];

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const pcOfName = (letter: string, accidental: string) =>
  (LETTER_PC[letter] + (accidental === "#" ? 1 : accidental === "b" ? 11 : 0)) % 12;

const SYMBOL = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/;

/** The chords in one stored bar ("Dm7 G7" → ["Dm7", "G7"]). */
export const barChords = (bar: string): string[] => bar.split(/\s+/).filter(Boolean);

export const joinBar = (chords: readonly string[]) => chords.join(" ");

/** A symbol the band can play: a known root, a known type, an optional bass note. */
export const isPlayableChord = (symbol: string): boolean => {
  const match = SYMBOL.exec(symbol.trim());
  if (!match) return false;
  return (CHORD_SUFFIXES as readonly string[]).includes(match[3]) && parseChordSymbol(symbol) !== null;
};

/** Bars a generated track can be built from: 1–32 bars of 1–2 playable chords each. */
export const areBarsValid = (bars: readonly string[]): boolean =>
  bars.length >= MIN_BARS &&
  bars.length <= MAX_BARS &&
  bars.every((bar) => {
    const chords = barChords(bar);
    return chords.length >= 1 && chords.length <= MAX_CHORDS_PER_BAR && chords.every(isPlayableChord);
  });

/** Splits a symbol into root and type, for the picker. Null for anything it can't show. */
export const splitChord = (symbol: string): { root: (typeof CHORD_ROOTS)[number]; suffix: ChordSuffix } | null => {
  const match = SYMBOL.exec(symbol.trim());
  if (!match || match[4]) return null;
  const pc = pcOfName(match[1], match[2]);
  const suffix = CHORD_SUFFIXES.find((candidate) => candidate === match[3]);
  return suffix === undefined ? null : { root: CHORD_ROOTS[pc], suffix };
};

/** One chord moved by `semitones`, its type and bass note kept, spelled with CHORD_ROOTS. */
export const transposeChord = (symbol: string, semitones: number): string => {
  const match = SYMBOL.exec(symbol.trim());
  if (!match) return symbol;
  const move = (letter: string, accidental: string) =>
    CHORD_ROOTS[(((pcOfName(letter, accidental) + semitones) % 12) + 12) % 12];
  const bass = match[4] ? `/${move(match[4], match[5] ?? "")}` : "";
  return `${move(match[1], match[2])}${match[3]}${bass}`;
};

/** A preset's bars in the key of `root`. */
export const presetInKey = (id: ChordPresetId, root: (typeof CHORD_ROOTS)[number]): string[] => {
  const preset = CHORD_PRESETS.find((candidate) => candidate.id === id) ?? CHORD_PRESETS[0];
  const semitones = CHORD_ROOTS.indexOf(root);
  return preset.bars.map((bar) => joinBar(barChords(bar).map((chord) => transposeChord(chord, semitones))));
};

/** How the chords read in one line: "C7 | F7 | Dm7 G7". */
export const formatBars = (bars: readonly string[]) => bars.join(" | ");

export const clampBpm = (bpm: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
