/**
 * The Jam Room checklist: what jazz teaching has players practise and pass
 * over a backing track, as 31 steps in six units. Inside a unit the steps run
 * from the easiest to the hardest. Nothing here is judged — the player ticks a
 * step off themselves.
 *
 * Step ids come from the owner's checklist document and are what Firestore
 * stores in `JamTrack.done`: never renumber them, only add new ones. 32–35
 * (12 keys, tempo ladder, ii–V–I vocabulary, several choruses) were taken
 * out; `cleanDone` drops them from stored progress, so do not reuse them.
 * English lives here; other languages translate `jam:steps.<id>.*` and
 * `jam:units.<id>.*` at render.
 */

export type JamSourceKind = "book" | "article" | "practice";

interface JamSourceEntry {
  kind: JamSourceKind;
  label: string;
  url: string | null;
}

/**
 * Where a step comes from. A book is named by its author alone, with no link:
 * the player can find the book, and a shop or review page is not ours to send
 * them to. An article or lesson keeps its link.
 */
export const JAM_SOURCES = {
  aebersold: { kind: "book", label: "Jamey Aebersold", url: null },
  crook: { kind: "book", label: "Hal Crook", url: null },
  galper: { kind: "book", label: "Hal Galper", url: null },
  harris: {
    kind: "article",
    label: "Barry Harris · bebop scale method",
    url: "https://learn.jazzguitarlessons.net/blog/barry-harris-bebop-scales-practice-model",
  },
  ligon: { kind: "book", label: "Bert Ligon", url: null },
  tagliarino: { kind: "book", label: "Barrett Tagliarino", url: null },
  goodrick: { kind: "book", label: "Mick Goodrick", url: null },
  bergonzi: { kind: "book", label: "Jerry Bergonzi", url: null },
  coker: { kind: "book", label: "Jerry Coker", url: null },
  terry: {
    kind: "article",
    label: "Clark Terry · imitate, assimilate, innovate",
    url: "https://www.jazzadvice.com/lessons/clark-terrys-3-steps-to-learning-improvisation/",
  },
  werner: { kind: "book", label: "Kenny Werner", url: null },
  wooten: { kind: "book", label: "Victor Wooten", url: null },
  premierGuitar: {
    kind: "article",
    label: "Premier Guitar · target tones in the blues",
    url: "https://www.premierguitar.com/articles/Deep_Blues_Target_Tones_Tighten_Up_Your_Blues_Soloing",
  },
  guitarWorld: {
    kind: "article",
    label: "Guitar World · the major 3rd in a blues solo",
    url: "https://www.guitarworld.com/lessons/the-major-3rd-is-the-key-to-a-killer-blues-solo-heres-why",
  },
  gordon: { kind: "book", label: "Edwin Gordon", url: null },
  /** Taught everywhere, written down by no one in particular. */
  practice: { kind: "practice", label: "Common jazz practice, no single author", url: null },
} as const satisfies Record<string, JamSourceEntry>;

export type JamSourceId = keyof typeof JAM_SOURCES;

export type JamLevel = 1 | 2 | 3;

export interface JamStep {
  id: number;
  title: string;
  level: JamLevel;
  /** One sentence: what the step is about. */
  about: string;
  /** When the player may call it done. */
  doneWhen: string;
  sources: readonly JamSourceId[];
}

export interface JamUnit {
  id: string;
  title: string;
  about: string;
  /** Step ids, easiest first. */
  steps: readonly number[];
}

const STEP_LIST: readonly JamStep[] = [
  { id: 1, title: "Know the form", level: 1, about: "Before you solo, learn how long the form is and where every chord changes.", doneWhen: "You get through the whole form without losing your place.", sources: ["aebersold", "practice"] },
  { id: 2, title: "Roots like a bass player", level: 1, about: "Play only the root of each chord, the way a bass player holds the band together.", doneWhen: "The root of every chord on beat 1, through the whole form, without a chart.", sources: ["practice"] },
  { id: 3, title: "Sing it, then play it", level: 2, about: "Hear a short idea in your head first, sing it, then find the same notes on the neck.", doneWhen: "A short pattern sung and then played exactly the same.", sources: ["gordon"] },
  { id: 4, title: "Learn 8 bars by ear", level: 3, about: "Copy a solo over this kind of track by ear: imitate it first, make it yours later.", doneWhen: "8 bars of a solo played together with the recording.", sources: ["terry"] },
  { id: 5, title: "Stay in the scale", level: 1, about: "Improvise using only the scale that fits the track.", doneWhen: "At least 9 in 10 of your notes in the scale, through the whole form.", sources: ["aebersold"] },
  { id: 6, title: "Arpeggios through the changes", level: 1, about: "Play only the notes of each chord and switch the moment the chord changes.", doneWhen: "Steady quarter notes, then eighths, using chord notes only.", sources: ["aebersold", "tagliarino"] },
  { id: 7, title: "Guide tones", level: 3, about: "Connect the 3rds and 7ths of the chords. These two notes carry the harmony.", doneWhen: "A line of 3rds and 7ths that moves to the nearest note of each next chord.", sources: ["galper", "ligon"] },
  { id: 8, title: "Nearest note of the next chord", level: 2, about: "At each change, step to the closest note of the new chord instead of jumping.", doneWhen: "On every change you move at most 2 frets to a note of the new chord.", sources: ["tagliarino"] },
  { id: 9, title: "End phrases on a chord tone", level: 2, about: "Your phrase can wander, but it lands on a note of the chord on a strong beat.", doneWhen: "Every phrase ends on a chord tone on beat 1 or beat 3.", sources: ["galper"] },
  { id: 10, title: "Chord tones on the beat", level: 3, about: "In running eighths, the chord notes fall on the beat and everything else in between.", doneWhen: "Eighth notes where the 1, 3, 5 and 7 of the chord land on the beat.", sources: ["harris"] },
  { id: 11, title: "Blues: the 3rd on the change", level: 2, about: "The 3rd of each new chord is the note that makes the change audible.", doneWhen: "The 3rd of the new chord on every change for 12 bars.", sources: ["premierGuitar", "guitarWorld"] },
  { id: 12, title: "Blues: 7th down to the 3rd", level: 2, about: "The 7th of the I chord slides a half step down into the 3rd of the IV. In A: G over A7 becomes F# over D7.", doneWhen: "The 7th of I falls a half step to the 3rd of IV, every time.", sources: ["guitarWorld"] },
  { id: 13, title: "Scales through the changes", level: 3, about: "Non-stop eighths where the scale changes exactly with the chord.", doneWhen: "Unbroken eighths, the scale switching right on each change.", sources: ["aebersold"] },
  { id: 14, title: "Chromatic approach", level: 3, about: "Reach a chord tone from a half step below, or circle it from both sides.", doneWhen: "Chord tones approached from a half step below, or enclosed.", sources: ["ligon", "harris"] },
  { id: 15, title: "Outline a ii–V–I", level: 3, about: "A line skeleton that spells out a ii–V–I and works in any key.", doneWhen: "Outlines through a ii–V–I in several keys.", sources: ["ligon"] },
  { id: 16, title: "Pattern 1-2-3-5", level: 2, about: "A four-note cell from the root of each chord. A classic jazz drill.", doneWhen: "From the root of every chord, in time, through the whole form.", sources: ["coker"] },
  { id: 17, title: "A pentatonic for each chord", level: 2, about: "Switch to a pentatonic that fits each chord as it comes.", doneWhen: "The pentatonic changes on every chord change.", sources: ["bergonzi"] },
  { id: 18, title: "Minor question, major answer", level: 1, about: "Ask with the minor pentatonic, answer with the major one. The oldest trick in the blues.", doneWhen: "A phrase from the minor pentatonic, answered from the major.", sources: ["premierGuitar"] },
  { id: 19, title: "Three subdivisions", level: 1, about: "Play the same idea in quarter notes, then eighths, then triplets.", doneWhen: "The same ideas in quarters, eighths and triplets.", sources: ["practice"] },
  { id: 20, title: "Start in different places", level: 2, about: "Most players start on beat 1. Move your entry around the bar.", doneWhen: "Phrases that start on beat 2, on beat 3 and on an off-beat.", sources: ["practice"] },
  { id: 21, title: "Sparse to busy", level: 3, about: "Control how many notes you play and change it on purpose.", doneWhen: "In one chorus you go from sparse to busy and back, on purpose.", sources: ["crook"] },
  { id: 22, title: "Phrase length", level: 2, about: "Decide how long a phrase is before you play it.", doneWhen: "Phrases of a set length, for example exactly 2 bars.", sources: ["crook"] },
  { id: 23, title: "Leave space", level: 1, about: "Silence is part of the solo. It lets the band and the listener breathe.", doneWhen: "2 bars of playing, 1 bar of rest, through the whole form.", sources: ["wooten", "practice"] },
  { id: 24, title: "Few notes", level: 1, about: "Fewer notes make you think about the rhythm, tone and timing of each one.", doneWhen: "A whole chorus on one note, then on three.", sources: ["werner", "practice"] },
  { id: 25, title: "Develop a motif", level: 3, about: "Take one short rhythm and carry it through the changes.", doneWhen: "One rhythmic motif moved across the next chords.", sources: ["crook"] },
  { id: 26, title: "One element per chorus", level: 2, about: "Pick one thing (dynamics, articulation or tone) and build a whole chorus around it.", doneWhen: "A chorus that is only about dynamics, articulation or tone.", sources: ["wooten"] },
  { id: 27, title: "Play relaxed", level: 3, about: "Improvise without forcing it and let the mistakes go by.", doneWhen: "A free solo where you stay loose the whole time. Only you can judge this one.", sources: ["werner"] },
  { id: 28, title: "Trade fours", level: 2, about: "Take turns with the band, four bars each, like a conversation.", doneWhen: "4 bars you, 4 bars the band, without losing the form.", sources: ["practice"] },
  { id: 29, title: "One string", level: 2, about: "Solo on a single string to see the neck as a line instead of boxes.", doneWhen: "A whole chorus on one string.", sources: ["goodrick"] },
  { id: 30, title: "Melody from memory", level: 2, about: "Know the tune before you solo over it.", doneWhen: "The melody in time, without notation.", sources: ["practice"] },
  { id: 31, title: "Comp the changes", level: 1, about: "Play the chords yourself, in rhythm, with just the root, 3rd and 7th.", doneWhen: "Root, 3rd and 7th chords in rhythm through the whole form.", sources: ["practice"] },
];

export const JAM_STEPS: Readonly<Record<number, JamStep>> = Object.fromEntries(
  STEP_LIST.map((step) => [step.id, step]),
);

export const JAM_UNITS: readonly JamUnit[] = [
  { id: "form", title: "Hear the form", about: "Know where you are in the track before you play anything clever.", steps: [1, 2, 3, 4] },
  { id: "chord_tones", title: "Chord tones", about: "Land on the notes each chord is made of, so the changes can be heard in your line.", steps: [5, 6, 9, 11, 12, 8, 7, 10] },
  { id: "rhythm", title: "Rhythm", about: "Same notes, more music: change where you start and how much you play.", steps: [19, 22, 20, 21] },
  { id: "phrasing", title: "Phrasing", about: "Make it sound intended: leave space, use fewer notes, chase one idea.", steps: [23, 24, 26, 28, 25, 27] },
  { id: "lines", title: "Lines", about: "Lines that move through the changes: pentatonics, patterns, chromatic notes.", steps: [18, 17, 29, 16, 13, 14, 15] },
  { id: "own_it", title: "Own the track", about: "Know the track inside out: comp its chords, then play its melody from memory.", steps: [31, 30] },
];

/** Every step in path order: unit by unit, easiest first. */
export const JAM_ORDER: readonly number[] = JAM_UNITS.flatMap((unit) => unit.steps);

export const JAM_STEP_COUNT = JAM_ORDER.length;
