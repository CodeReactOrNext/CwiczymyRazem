/**
 * The picture at the top of each step's lesson. Notes and chords are the same
 * in every language; any other word in a figure is a key the lesson text
 * translates (`JamLessonText.fig`), shown as is when it has no entry.
 */

/** How a note is drawn: the root, a chord tone, a note heading for one, or any other scale note. */
export type NoteRole = "root" | "chord" | "target" | "approach" | "scale";

export interface FigureNote {
  name: string;
  /** Its job over the chord, under the name: "3", "♭7"… */
  degree?: string;
  role: NoteRole;
}

/** A dot on the neck. Strings count from the high e (1) to the low E (6). */
export interface NeckDot {
  string: 1 | 2 | 3 | 4 | 5 | 6;
  fret: number;
  label: string;
  role: NoteRole;
}

export interface NeckPanel {
  title?: string;
  /** First and last fret shown. */
  from: number;
  to: number;
  dots: NeckDot[];
}

/** A note in a voice: its name, how high it sounds (semitones), its degree. */
export type VoiceNote = [name: string, pitch: number, degree?: string];

export interface SpanSegment {
  bars: number;
  label?: string;
  tone: "you" | "band" | "rest";
  /** How busy it is, as a row of dots. */
  dots?: number;
}

export interface BeatRow {
  label: string;
  /** Slots in the bar: quarters, eighths or triplets. */
  slots: 4 | 8 | 12;
  notes: { at: number; label?: string; role?: NoteRole }[];
}

export type JamFigure =
  | { kind: "form"; bars: { chord: string; note?: string }[]; showChanges?: boolean }
  | { kind: "neck"; panels: NeckPanel[] }
  | { kind: "beats"; rows: BeatRow[] }
  | { kind: "line"; groups: { label: string; notes: FigureNote[] }[] }
  | { kind: "voices"; chords: string[]; voices: { notes: VoiceNote[]; moves?: string[] }[] }
  | { kind: "scales"; rows: { label: string; notes: string[]; highlight: string[] }[] }
  | { kind: "spans"; rows: SpanSegment[][] }
  | { kind: "flow"; stages: string[] };

const BLUES_IN_A = ["A7", "D7", "A7", "A7", "D7", "D7", "A7", "A7", "E7", "D7", "A7", "E7"];
const THIRD_OF: Record<string, string> = { A7: "C#", D7: "F#", E7: "G#" };

const n = (name: string, role: NoteRole, degree?: string): FigureNote => ({ name, role, degree });

export const JAM_LESSON_FIGURES: Readonly<Record<number, JamFigure>> = {
  1: { kind: "form", bars: BLUES_IN_A.map((chord) => ({ chord })), showChanges: true },
  2: {
    kind: "neck",
    panels: [
      {
        from: 3,
        to: 8,
        dots: [
          { string: 6, fret: 5, label: "A", role: "root" },
          { string: 5, fret: 5, label: "D", role: "root" },
          { string: 5, fret: 7, label: "E", role: "root" },
        ],
      },
    ],
  },
  3: { kind: "flow", stages: ["hear", "sing", "find", "together"] },
  4: { kind: "flow", stages: ["imitate", "assimilate", "innovate"] },
  5: {
    kind: "neck",
    panels: [
      {
        title: "A minor pentatonic",
        from: 4,
        to: 9,
        dots: [
          { string: 6, fret: 5, label: "R", role: "root" },
          { string: 6, fret: 8, label: "♭3", role: "scale" },
          { string: 5, fret: 5, label: "4", role: "scale" },
          { string: 5, fret: 7, label: "5", role: "scale" },
          { string: 4, fret: 5, label: "♭7", role: "scale" },
          { string: 4, fret: 7, label: "R", role: "root" },
          { string: 3, fret: 5, label: "♭3", role: "scale" },
          { string: 3, fret: 7, label: "4", role: "scale" },
          { string: 2, fret: 5, label: "5", role: "scale" },
          { string: 2, fret: 8, label: "♭7", role: "scale" },
          { string: 1, fret: 5, label: "R", role: "root" },
          { string: 1, fret: 8, label: "♭3", role: "scale" },
        ],
      },
    ],
  },
  6: {
    kind: "neck",
    panels: [
      {
        title: "A7",
        from: 3,
        to: 9,
        dots: [
          { string: 6, fret: 5, label: "R", role: "root" },
          { string: 5, fret: 4, label: "3", role: "chord" },
          { string: 5, fret: 7, label: "5", role: "chord" },
          { string: 4, fret: 5, label: "♭7", role: "chord" },
          { string: 4, fret: 7, label: "R", role: "root" },
          { string: 3, fret: 6, label: "3", role: "chord" },
          { string: 2, fret: 5, label: "5", role: "chord" },
          { string: 2, fret: 8, label: "♭7", role: "chord" },
          { string: 1, fret: 5, label: "R", role: "root" },
        ],
      },
    ],
  },
  7: {
    kind: "voices",
    chords: ["A7", "D7", "A7"],
    voices: [
      { notes: [["C#", 61, "3"], ["C", 60, "♭7"], ["C#", 61, "3"]], moves: ["half", "half"] },
      { notes: [["G", 55, "♭7"], ["F#", 54, "3"], ["G", 55, "♭7"]], moves: ["half", "half"] },
    ],
  },
  8: {
    kind: "voices",
    chords: ["A7", "D7"],
    voices: [
      { notes: [["G", 67, "♭7"], ["F#", 66, "3"]], moves: ["fret1"] },
      { notes: [["C#", 61, "3"], ["D", 62, "R"]], moves: ["fret1"] },
      { notes: [["A", 57, "R"], ["A", 57, "5"]], moves: ["same"] },
    ],
  },
  9: {
    kind: "beats",
    rows: [
      {
        label: "A7",
        slots: 8,
        notes: [
          { at: 0, label: "E", role: "scale" },
          { at: 1, label: "D", role: "scale" },
          { at: 2, label: "C", role: "scale" },
          { at: 3, label: "B", role: "scale" },
          { at: 4, label: "C#", role: "target" },
        ],
      },
    ],
  },
  10: {
    kind: "beats",
    rows: [
      {
        label: "A7",
        slots: 8,
        notes: [
          { at: 0, label: "A", role: "root" },
          { at: 1, label: "G#", role: "scale" },
          { at: 2, label: "G", role: "chord" },
          { at: 3, label: "F#", role: "scale" },
          { at: 4, label: "E", role: "chord" },
          { at: 5, label: "D", role: "scale" },
          { at: 6, label: "C#", role: "chord" },
          { at: 7, label: "B", role: "scale" },
        ],
      },
    ],
  },
  11: {
    kind: "form",
    bars: BLUES_IN_A.map((chord, i) => ({
      chord,
      note: i === 0 || chord !== BLUES_IN_A[i - 1] ? THIRD_OF[chord] : undefined,
    })),
    showChanges: true,
  },
  12: {
    kind: "voices",
    chords: ["A7", "D7"],
    voices: [{ notes: [["G", 67, "♭7"], ["F#", 66, "3"]], moves: ["half"] }],
  },
  13: {
    kind: "scales",
    rows: [
      { label: "a_mixo", notes: ["A", "B", "C#", "D", "E", "F#", "G"], highlight: ["C#"] },
      { label: "d_mixo", notes: ["A", "B", "C", "D", "E", "F#", "G"], highlight: ["C"] },
    ],
  },
  14: {
    kind: "line",
    groups: [
      { label: "below", notes: [n("C", "approach"), n("C#", "target", "3")] },
      { label: "enclose", notes: [n("D", "approach"), n("C", "approach"), n("C#", "target", "3")] },
    ],
  },
  15: {
    kind: "voices",
    chords: ["Dm7", "G7", "Cmaj7"],
    voices: [
      { notes: [["C", 72, "♭7"], ["B", 71, "3"], ["B", 71, "7"]], moves: ["half", "same"] },
      { notes: [["F", 65, "♭3"], ["F", 65, "♭7"], ["E", 64, "3"]], moves: ["same", "half"] },
    ],
  },
  16: {
    kind: "line",
    groups: [
      { label: "A7", notes: [n("A", "root", "1"), n("B", "scale", "2"), n("C#", "chord", "3"), n("E", "chord", "5")] },
      { label: "D7", notes: [n("D", "root", "1"), n("E", "scale", "2"), n("F#", "chord", "3"), n("A", "chord", "5")] },
      { label: "E7", notes: [n("E", "root", "1"), n("F#", "scale", "2"), n("G#", "chord", "3"), n("B", "chord", "5")] },
    ],
  },
  17: {
    kind: "scales",
    rows: [
      { label: "a_pent", notes: ["A", "B", "C#", "E", "F#"], highlight: ["C#"] },
      { label: "d_pent", notes: ["D", "E", "F#", "A", "B"], highlight: ["F#"] },
      { label: "e_pent", notes: ["E", "F#", "G#", "B", "C#"], highlight: ["G#"] },
    ],
  },
  18: {
    kind: "scales",
    rows: [
      { label: "question", notes: ["A", "C", "D", "E", "G"], highlight: ["C"] },
      { label: "answer", notes: ["A", "B", "C#", "E", "F#"], highlight: ["C#"] },
    ],
  },
  19: {
    kind: "beats",
    rows: [
      { label: "quarters", slots: 4, notes: [0, 1, 2, 3].map((at) => ({ at })) },
      { label: "eighths", slots: 8, notes: [0, 1, 2, 3, 4, 5, 6, 7].map((at) => ({ at })) },
      { label: "triplets", slots: 12, notes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((at) => ({ at })) },
    ],
  },
  20: {
    kind: "beats",
    rows: [
      { label: "from_2", slots: 8, notes: [{ at: 2, role: "target" }, { at: 3 }, { at: 4 }, { at: 5 }] },
      { label: "from_3", slots: 8, notes: [{ at: 4, role: "target" }, { at: 5 }, { at: 6 }, { at: 7 }] },
      { label: "from_and", slots: 8, notes: [{ at: 1, role: "target" }, { at: 2 }, { at: 3 }, { at: 4 }] },
    ],
  },
  21: {
    kind: "spans",
    rows: [[1, 2, 4, 8, 8, 4, 2, 1].map((dots) => ({ bars: 1, tone: "you" as const, dots }))],
  },
  22: {
    kind: "spans",
    rows: [
      [
        { bars: 2, tone: "you", label: "bars_2" },
        { bars: 2, tone: "rest", label: "rest" },
        { bars: 2, tone: "you", label: "bars_2" },
        { bars: 2, tone: "rest", label: "rest" },
      ],
      [
        { bars: 4, tone: "you", label: "bars_4" },
        { bars: 4, tone: "rest", label: "rest" },
      ],
    ],
  },
  23: {
    kind: "spans",
    rows: [0, 1].map(() => [
      { bars: 2, tone: "you" as const, label: "play" },
      { bars: 1, tone: "rest" as const, label: "rest" },
      { bars: 2, tone: "you" as const, label: "play" },
      { bars: 1, tone: "rest" as const, label: "rest" },
    ]),
  },
  24: {
    kind: "beats",
    rows: [
      { label: "one_note", slots: 8, notes: [{ at: 0, label: "E" }, { at: 3, label: "E" }, { at: 4, label: "E", role: "target" }] },
      {
        label: "three_notes",
        slots: 8,
        notes: [{ at: 1, label: "E" }, { at: 2, label: "G" }, { at: 4, label: "A", role: "target" }, { at: 7, label: "G" }],
      },
    ],
  },
  25: {
    kind: "beats",
    rows: [
      { label: "A7", slots: 8, notes: [{ at: 0, label: "E" }, { at: 1, label: "E" }, { at: 3, label: "C#", role: "target" }] },
      { label: "D7", slots: 8, notes: [{ at: 0, label: "F#" }, { at: 1, label: "F#" }, { at: 3, label: "D", role: "target" }] },
      { label: "E7", slots: 8, notes: [{ at: 0, label: "G#" }, { at: 1, label: "G#" }, { at: 3, label: "E", role: "target" }] },
    ],
  },
  26: { kind: "flow", stages: ["dynamics", "articulation", "tone"] },
  27: { kind: "flow", stages: ["breathe", "loose", "keep_going", "whole_chorus"] },
  28: {
    kind: "spans",
    rows: [
      [
        { bars: 4, tone: "you", label: "you" },
        { bars: 4, tone: "band", label: "band" },
        { bars: 4, tone: "you", label: "you" },
      ],
      [
        { bars: 4, tone: "band", label: "band" },
        { bars: 4, tone: "you", label: "you" },
        { bars: 4, tone: "band", label: "band" },
      ],
    ],
  },
  29: {
    kind: "neck",
    panels: [
      {
        title: "A Mixolydian · G string",
        from: 1,
        to: 14,
        dots: [
          { string: 3, fret: 2, label: "R", role: "root" },
          { string: 3, fret: 4, label: "2", role: "scale" },
          { string: 3, fret: 6, label: "3", role: "chord" },
          { string: 3, fret: 7, label: "4", role: "scale" },
          { string: 3, fret: 9, label: "5", role: "chord" },
          { string: 3, fret: 11, label: "6", role: "scale" },
          { string: 3, fret: 12, label: "♭7", role: "chord" },
          { string: 3, fret: 14, label: "R", role: "root" },
        ],
      },
    ],
  },
  30: { kind: "flow", stages: ["sing_tune", "find_tune", "with_track", "no_chart"] },
  31: {
    kind: "neck",
    panels: [
      {
        title: "A7",
        from: 4,
        to: 7,
        dots: [
          { string: 6, fret: 5, label: "R", role: "root" },
          { string: 4, fret: 5, label: "♭7", role: "chord" },
          { string: 3, fret: 6, label: "3", role: "chord" },
        ],
      },
      {
        title: "D7",
        from: 3,
        to: 6,
        dots: [
          { string: 5, fret: 5, label: "R", role: "root" },
          { string: 4, fret: 4, label: "3", role: "chord" },
          { string: 3, fret: 5, label: "♭7", role: "chord" },
        ],
      },
    ],
  },
};
