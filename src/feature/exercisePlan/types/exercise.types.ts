import type { BandStyleId } from "feature/autoBacking/styles";
import type { MetronomeGrid } from "feature/exercisePlan/components/Metronome/utils/meterGrid";
import type { EarQuizConfig } from "feature/exercisePlan/logic/earQuiz/earQuiz.types";
import type { GuitarSkillId } from "feature/skills/skills.types";
import type { SongArrangement } from "feature/songs/types/songs.type";
import type { StaticImageData } from "next/image";
import type { Instrument } from "utils/audio/tunings";


export type DifficultyLevel = "beginner" | "easy" | "medium" | "hard";
export type ExerciseCategory = "technique" | "theory" | "creativity" | "hearing" | "mixed";

export type LocalizedContent = string;

/**
 * What a hunt's goal card shows while the answer itself stays hidden — the
 * question, not the solution. Interval Hunt puts a root and an interval here;
 * the chord drills put a chord symbol and a degree.
 */
export interface HuntPrompt {
  title: string;
  subtitle?: string;
  /** What the title IS, in a word: "chord", "root". Without it the card guesses
   *  from the spelling, which reads a bare major triad ("D") as a root note. */
  subjectCaption?: string;
  /** The caption under the answer once it's revealed, when it should say more
   *  than the question did. The drills that ask in ordinals name the degree both
   *  ways there — "7th · ♭7" — so the reveal teaches the chromatic name the
   *  prompt deliberately withheld. Defaults to `subtitle`. */
  answerCaption?: string;
  /** Drills that walk a fixed sequence rather than rolling at random: the whole
   *  loop and the step the prompt is currently on. Rendered as a strip under the
   *  card, so the player can see the change that's coming and prepare for it —
   *  which is most of the skill in playing over chord changes. */
  steps?: { labels: string[]; activeIndex: number };
  /** Interval drills that place the root for the player: the cell it sits on
   *  (string 1 = high e). The player then only clicks the interval above it. */
  anchor?: { string: number; fret: number };
  /** Interval drills answered on the guitar: the root's cells inside the
   *  round's window (string 1 = high e), marked on the neck so the player
   *  starts from a root. The answer's cells are never given. */
  rootCells?: { string: number; fret: number }[];
}

export interface BendPoint {
  /** Relative position in the note: 0.0 = note start, 1.0 = note end */
  position: number;
  /** Pitch shift in cents (100 = 1 semitone, 200 = 1 whole step) */
  cents: number;
}

export interface TablatureNote {
  string: number; // 1-6 (1 is high E)
  fret: number;
  isAccented?: boolean;
  isHammerOn?: boolean;
  isPullOff?: boolean;
  isBend?: boolean;
  /** Full bend automation curve — preferred over bendSemitones when present */
  bendCurve?: BendPoint[];
  bendSemitones?: number; // 1 = half step, 2 = whole step (kept for display badge)
  isPreBend?: boolean;
  isRelease?: boolean;
  isVibrato?: boolean;
  isTap?: boolean;
  dynamics?: number; // 0.0 (pp) to 1.0 (ff) — expected volume level
  // Real sounding MIDI pitch. Drums: GM note (35=kick, 38=snare, …). Vocals: notated pitch.
  // Guitar/bass: open-string tuning + fret, so alternate tunings (Drop C/D, 7-string, capo)
  // score against the actual pitch instead of assuming standard tuning.
  midiNote?: number;
  // Extended techniques
  isDead?: boolean;       // muted/dead note — shown as X, percussive thud sound
  isGhost?: boolean;      // ghost note — softer, shown semi-transparent
  isPalmMute?: boolean;   // palm mute — heavy muting, very short decay
  isLetRing?: boolean;    // let ring — sustained beyond beat duration
  isStaccato?: boolean;   // staccato — very short, detached
  harmonicType?: number;  // 0=None, 1=Natural, 2=Artificial, 3=Tapped, 4=Pinch, 5=Semi — the pitch that rings: utils/audio/harmonics
  slideIn?: number;       // 0=None, 1=IntoFromBelow, 2=IntoFromAbove
  slideOut?: number;      // 0=None, 1=Shift, 2=Legato, 3=SlideTo
  /** Fretting-hand finger: 1 = index, 2 = middle, 3 = ring, 4 = pinky. Drawn as a
   *  small badge beside the note; omitted = no fingering shown. */
  finger?: 1 | 2 | 3 | 4;
  /** A generated backing note the band plays only from this live energy up
   *  (0–4) — a boss score fills in and thins out with the player's run; -1:
   *  only while the player is in danger. Absent: always. See AmbientBand.plays. */
  layer?: number;
}

/** Picking direction marked above the tab: "down" = ⊓ (downstroke), "up" = ⋁ (upstroke). */
export type PickStroke = "down" | "up";

/** A string still ringing from the beat before — a note held on with a tie,
 *  often over a bar line. `fret` is the held note's own. */
export interface TiedNote {
  string: number;
  fret: number;
}

export interface TablatureBeat {
  notes: TablatureNote[];
  duration: number; // 1 = quarter note, 0.5 = eighth note
  chordName?: string;
  tuplet?: number; // e.g. 3 = triplet, 5 = quintuplet
  /** Picking direction for the whole beat — a chord is struck one way, not per note.
   *  Rendered above the staff in both the flat tab and the standard notation
   *  (alphaTex `{sd}` / `{su}`). Omitted = no marking. */
  pickStroke?: PickStroke;
  /** Notes held on from the beat before (utils/tabTies). Kept out of `notes` on
   *  purpose: nothing is picked here, so scoring, detection and the backing —
   *  everything that reads `notes` as attacks — must not see them. The board
   *  draws them, the playback rings the held note on, the notation ties it.
   *  A beat with ties and no notes is not a rest. */
  ties?: TiedNote[];
}

export interface TablatureMeasure {
  beats: TablatureBeat[];
  timeSignature: [number, number]; // e.g. [4, 4]
  /** If true, this measure is played only on the first loop — skipped on all subsequent repeats */
  firstLoopOnly?: boolean;
  /** If true, this measure is played only on the last loop — skipped on all preceding repeats */
  lastLoopOnly?: boolean;
  /** Tempo ratio relative to score.tempo (e.g. 0.869 = 146/168). Present only when the
   *  tempo changes at this measure. The cursor uses it to compute effective BPM so that
   *  playback speed-scaling (bpm / originalBpm) stays in sync with AlphaTabPlayer. */
  tempoChange?: number;
  /** Tempo changes that land inside the measure rather than on its first beat — a
   *  ritardando written out over one bar. `at` is in quarter notes from the bar's
   *  start, `ratio` is relative to score.tempo like `tempoChange`. The bar after
   *  one of these always carries its own `tempoChange`. */
  tempoShifts?: { at: number; ratio: number }[];
  /** Where the bar is written in the score, in quarter notes from its start. Only
   *  on Guitar Pro imports whose repeats were unfolded, where the bars are stored
   *  in the order they are played and so no longer line up with the page. */
  scoreBeat?: number;
  /** A named part of the song starts on this bar ("Chorus", "Solo") — the marker
   *  a Guitar Pro file carries. It runs until the next bar that has one. */
  section?: string;
}

export interface ImprovPrompt {
  text: string;
  category: 'notes' | 'rhythm' | 'dynamics' | 'phrasing' | 'position' | 'technique' | 'behavior' | 'style' | 'form' | 'harmony' | 'melody';
}

export interface SequenceRepeatRiddleConfig {
  mode: 'sequenceRepeat';
  difficulty: 'easy' | 'medium' | 'hard';
  noteCount: number;
  range?: { minFret: number; maxFret: number; strings: number[] };
}

export interface ImprovPromptRiddleConfig {
  mode: 'improvPrompt';
  difficulty: 'easy' | 'medium' | 'hard';
  promptIntervalSeconds: number;
  prompts: ImprovPrompt[];
  simultaneousPrompts: number;
}

type ExerciseRiddleConfig = SequenceRepeatRiddleConfig | ImprovPromptRiddleConfig;

// ─── Strumming Pattern Types ─────────────────────────────────────────────────

type StrumDirection = 'down' | 'up' | 'miss';

export interface StrumBeat {
  /** Which direction to strum, or 'miss' for silence/gap */
  direction: StrumDirection;
  /** Muted / chuck strum — shown with an X */
  muted?: boolean;
  /** Accented — louder emphasis */
  accented?: boolean;
}

/**
 * One repeating strum pattern (e.g. one bar of 4/4 with 8th-note subdivisions).
 * `strums` length must equal `timeSignature[0] * subdivisions`.
 */
export interface StrumPattern {
  name?: string;
  timeSignature: [number, number];
  /** Subdivisions per beat: 2 = 8th notes, 4 = 16th notes */
  subdivisions: number;
  strums: StrumBeat[];
  /** Optional chord label displayed above this pattern (single chord) */
  chord?: string;
  /** Optional chord progression — one chord name per loop/bar, cycles automatically */
  chords?: string[];
}

// ─────────────────────────────────────────────────────────────────────────────

/** The instrument a tab track sounds as. "keys" (the pad) and "arp" are only
 *  written by the generated backing — Guitar Pro imports never produce them. */
export type TabTrackType = 'guitar' | 'bass' | 'drums' | 'vocals' | 'keys' | 'arp';

export interface BackingTrack {
  id: string;
  name: string;
  measures: TablatureMeasure[];
  trackType?: TabTrackType;
  /** Strings on the instrument, when the track says (a Guitar Pro import does) — 4 for most basses. */
  stringCount?: number;
  /** MIDI note of each open string as a Guitar Pro file tunes it, string 1 (the highest) first. */
  openStringMidi?: number[];
  pan?: number; // -1.0 (left) to 1.0 (right)
  /** Written by the auto-backing generator rather than imported or authored —
   *  played on the synthesised backing band (feature/autoBacking/synth). */
  generated?: boolean;
  /** The generated band that plays it (feature/autoBacking/styles) — absent = ambient. */
  bandStyle?: BandStyleId;
}

/** The two ways a song from the library can be practised inside a routine. */
export type SongPracticeMode = "gp" | "sections";

/** What a mic-scored run rewards on top of hitting the notes — see Exercise.scoringFocus. */
export type ScoringFocus = "timing" | "pitch";

/** Playing and resting in turns inside one exercise — see utils/rests. */
export interface RestSetting {
  playSeconds: number;
  restSeconds: number;
}

export interface Exercise {
  id: string;
  premium?: boolean;
  /** ISO date (YYYY-MM-DD) the exercise was added to the library. Used to show a
   *  "New" badge and surface recent exercises at the top of the browse table.
   *  See feature/exercisePlan/utils/isExerciseNew. */
  addedAt?: string;
  title: LocalizedContent;
  description: LocalizedContent;
  difficulty: DifficultyLevel;
  category: ExerciseCategory;
  timeInMinutes: number;
  /** Plan items only: a break of this many minutes follows the item. Not part
   *  of the practice time — every total keeps summing `timeInMinutes`. See
   *  utils/planBreaks. */
  breakAfter?: number;
  /** Plan items only: the item is played in rounds with a rest between them. */
  rests?: RestSetting;
  /** How long the exercise runs as a learning-path exam, when that differs from
   *  practice. Practice and the leaderboard keep `timeInMinutes`. */
  examTimeInMinutes?: number;
  instructions: LocalizedContent[];
  tips: LocalizedContent[];
  whyItMatters?: string;
  metronomeSpeed: {
    min: number;
    max: number;
    recommended: number;
  } | null;
  relatedSkills: GuitarSkillId[];
  image?: StaticImageData;
  videoUrl?: string | null;
  imageUrl?: string | null;
  spotifyId?: string;
  youtubeVideoId?: string;
  isPlayalong?: boolean;
  links?: {
    label: string;
    url: string;
  }[];
  tablature?: TablatureMeasure[];
  /** What the tablature is written for — a bass tab numbers its strings 1 (G) … 4 (E). Absent = guitar. */
  instrument?: Instrument;
  /** The tuning preset the tablature is written in (utils/audio/tunings) — e.g. a
   *  seven-string Drop A tab. Absent = the instrument's standard tuning. */
  tuningId?: string;
  backingTracks?: BackingTrack[];
  gpFileUrl?: string;
  hideTablatureNotes?: boolean;
  customGoal?: string;
  customGoalDescription?: string;
  /** For exercises whose customGoal is randomized: picks a fresh target. Called
   *  once when the exercise is entered or restarted, so the goal stays stable
   *  during a session (e.g. across pauses). See randomNoteHunt. */
  rerollCustomGoal?: () => void;
  /** Marks a rotating note-hunt: the target note is re-rolled every
   *  `rotateSeconds` (via rerollCustomGoal) while the session is playing, with a
   *  visible countdown. `mode` selects the variant:
   *   - "octaves" (default): find the note across the whole neck.
   *   - "region": also rotates a fretboard window (customGoalRegion) + renders the neck.
   *   - "interval": customGoal is the (hidden) answer; show customGoalPrompt instead.
   *   - "chord": customGoal is a chord name; track its tones via useChordHunt.
   *   - "click": no mic — the player clicks the target note's position(s) directly
   *     on a fretboard diagram (customGoalRegion + customGoalStrings scope the
   *     valid cells). See useClickHunt / ClickHuntPanel.
   *   - "intervalClick": the click drill in two steps — customGoalPrompt holds the
   *     root + interval, customGoal the (hidden) note the interval lands on. The
   *     player places one root (or the game does, `rootGiven`), then clicks the
   *     note exactly that interval above it. See useIntervalClickHunt /
   *     IntervalClickPanel.
   *   - "accumulate": like "octaves", but progress accumulates ACROSS rotations
   *     instead of resetting per-target — the exam accuracy is (distinct notes
   *     completed so far) / 12, for "hit every chromatic note before the clock
   *     runs out" exams. See the String Hunt / Whole Neck Hunt exercises.
   *  See randomNoteHunt / fretboardRegionHunt / intervalHunt / buildTheChord. */
  noteHuntConfig?: {
    rotateSeconds: number;
    mode?: "octaves" | "region" | "interval" | "chord" | "click" | "accumulate" | "intervalClick";
    /** When the drill moves to the next target. Defaults to "timer".
     *   - "timer": the countdown owns the pace — miss it and the target rotates
     *     anyway. The pressure is the point for the drills that are races.
     *   - "solved": the target holds until it is answered, then advances after a
     *     short beat, and no countdown is shown. `rotateSeconds` is ignored (set
     *     it to 0), so a player working something out is never cut off
     *     mid-thought.
     *   - "bar": the metronome owns the pace — targets change on the bar line,
     *     every `advanceEveryBars` bars, so the changes land in time with the
     *     click instead of on a stopwatch of their own. Needs the metronome to be
     *     running; when it isn't, `rotateSeconds` takes over as the fallback, so
     *     the drill still moves for a player with the click off. */
    advanceOn?: "timer" | "solved" | "bar";
    /** Bars per target under `advanceOn: "bar"`. Defaults to 1. */
    advanceEveryBars?: number;
    /** Every round ends on an answer: the session clock stops, a strip over the
     *  session bar says how the round went, and the next target follows on its
     *  own. For countdown hunts; off in exams. Click-answered ones keep it in
     *  exams too and never stop the clock. */
    roundVerdict?: boolean;
    /** The player picks the string(s) and the note pool inside the session
     *  (NoteLearnerPicker); the exercise rolls its targets from that choice. */
    pickTargets?: boolean;
    /** "intervalClick" only: the game places the root itself (prompt.anchor),
     *  so a round is one click, the interval. Without it the player picks the
     *  root first. */
    rootGiven?: boolean;
    /** "interval" only: the round's frets are shown as a place to look, but the
     *  answer counts in any octave the guitar has. Without it only an octave the
     *  lit frets hold counts. */
    anyOctave?: boolean;
    /** "interval" only: a stricter answer than the shared detection takes — the
     *  note has to be played in the round (its own attack, or legato on a
     *  ringing string), hold ~150 ms and sit within ±40 cents. See useNoteHunt
     *  (isFreshAnswer, STRICT_*). */
    strictAnswer?: boolean;
  };
  /** Restricts which strings (1-6, 1 = high e) are in play. Omitted = all 6.
   *  Combined with customGoalRegion's fret window to compute the exact set of
   *  valid (string, fret) positions — the clickable targets in "click" mode, and
   *  in the mic-driven modes the octaves that count as a hit (one string + a
   *  12-fret window = exactly one octave per note, which is how "play it on the
   *  G string" gets enforced through a pitch detector that can't hear strings). */
  customGoalStrings?: number[];
  /** Rotating hunts: returns a fresh target each call. A plain function (not a
   *  getter) so it survives object spreads/clones — the rotation hook holds the
   *  result in React state. See randomNoteHunt / intervalHunt / buildTheChord. */
  rollHuntTarget?: () => {
    goal: string;
    prompt?: HuntPrompt;
    region?: { startFret: number; endFret: number };
    /** Strings in play for this target, when the drill lets the player pick
     *  them during the session. Overrides `customGoalStrings`. */
    strings?: number[];
  };
  /** For region-mode note hunts: the fret window the target must be found in.
   *  Re-rolled alongside customGoal. */
  customGoalRegion?: { startFret: number; endFret: number };
  /** Prompt to show on the goal card when the answer must stay hidden (interval
   *  mode): e.g. { title: "A", subtitle: "Perfect 5th ↑" }. The real target stays
   *  in customGoal for detection. Re-rolled alongside customGoal. */
  customGoalPrompt?: HuntPrompt;
  riddleConfig?: ExerciseRiddleConfig;
  /** Scale Note Hunt: the player picks a scale box under the neck and finds
   *  every note of it, clicking the diagram or playing into the mic. No tab, no
   *  tempo. See ScaleHuntPanel / feature/exercisePlan/logic/scaleHunt. */
  scaleHuntConfig?: { input: "click" | "mic" };
  /** Turns the exercise into one of the click-to-answer listening quizzes
   *  (chord quality, progression, tuning by ear, scale/mode). The panel plays
   *  the question and grades the answer itself — no mic, no tablature.
   *  See EarQuizPanel / feature/exercisePlan/logic/earQuiz. */
  earQuizConfig?: EarQuizConfig;
  /**
   * Click grid the session hands the metronome when this exercise is entered,
   * instead of the one it would read off the tab.
   *
   * Escape hatch, with no users today: the derivation covers every meter a time
   * signature can state, including a tab that alternates two of them (see
   * deriveMetronomeGrid). Reach for this only when a drill needs a click that a
   * time signature cannot express — an inner grouping, say — and accept that the
   * grid then goes read-only, since a hand-made pattern has no sensible answer to
   * "add a beat".
   */
  metronomeGrid?: MetronomeGrid;
  strummingPatterns?: StrumPattern[];
  _generatorConfig?: any;
  /** The session band its generated backing is played by, when the style is
   *  the point of the exercise. The player's own pick then doesn't apply. */
  bandStyle?: BandStyleId;
  /** Audio file played as backing in exam mode. sourceBpm must match the file's recorded tempo. */
  examBacking?: { url: string; sourceBpm: number };
  /** Overrides the derived "no guitar needed" answer for exercises the shape of
   *  the config can't reveal — e.g. the metronome gap test, which is answered
   *  with the spacebar. See feature/exercisePlan/utils/isNoGuitarExercise. */
  noGuitarNeeded?: boolean;
  disableMic?: boolean;
  /** What the mic score rewards beyond hitting the notes. "timing" (default)
   *  grades every hit by how close to the beat it landed; "pitch" grades
   *  bends, pre-bends and releases by how close to the written pitch they got
   *  and doesn't charge for timing — for drills that are about intonation. */
  scoringFocus?: ScoringFocus;
  disableBackingTrack?: boolean;
  disableTuner?: boolean;
  isHiddenFromLibrary?: boolean;
  requiresBackingTrack?: boolean;
  /** Overrides the generic YouTube search phrases in BackingTrackPicker with
   *  phrasing tailored to this exercise (e.g. "Single Chord Backing Track"
   *  instead of just "Guitar Backing Track"). Only used when requiresBackingTrack
   *  is set. Picked randomly, never repeating the previous pick — same rotation
   *  logic as the default phrase list. */
  backingTrackSearchQueries?: string[];
  additionalText?: string;
  isHiddenFromLanding?: boolean;
  /** Present when this plan item is a song from the library rather than a
   *  technical exercise (see utils/songToExercise). The session renders the
   *  player's attached Guitar Pro tab for it, or the song panel when there is
   *  none, and credits the item's measured time to the song — once, as a slice
   *  of the session's category totals (see utils/planSongPractice). */
  songData?: {
    songId: string;
    title: string;
    artist: string;
    coverUrl?: string;
    /** How the song is practised in the session, chosen when it was added to
     *  the plan: the attached Guitar Pro tab, or the section map over the
     *  pinned YouTube video. Absent on older items — those show the tab when
     *  one is attached and the plain song panel otherwise. */
    mode?: SongPracticeMode;
  };
}

export interface ExercisePlan {
  id: string;
  title: string;
  createdAt?: Date;
  updatedAt?: Date;
  difficulty: DifficultyLevel;
  description: string;
  category: ExerciseCategory | 'mixed';
  exercises: Exercise[];
  userId: string;
  image: StaticImageData | null;
  premium?: boolean;
  author?: {
    name: string;
    avatar: StaticImageData;
  };
  isPublic?: boolean;
  authorUsername?: string;
  /** Author's avatar URL, stored when a user publishes their plan to the community. */
  authorAvatar?: string;
  /** Optional appearance overrides chosen in the create/edit wizard. Resolved to
   *  Tailwind classes / icon component via feature/exercisePlan/data/planAppearance.
   *  When absent, PlanCard falls back to the category-derived style. */
  icon?: string;
  color?: string;
  /** Set when this plan is a synthetic wrapper around a single song (e.g. GP-file/tab
   *  practice from `/songs/practice/[songId]`), so the session report is logged and
   *  scored as a song practice instead of a generic exercise. */
  song?: {
    id: string;
    title: string;
    artist: string;
    /** Arrangement (lead / rhythm / bass) the session's time is booked on. */
    arrangement?: SongArrangement;
  };
  /** The key the tab's recording is kept under on this computer (see
   *  tabBackingKey) — a tab practised from My Tabs, or the tab pinned to the
   *  plan's song. A recording and its sync belong to the tab; a song's own key
   *  is only read when the tab has none yet. */
  tabBackingKey?: string;
  /** Set when the session plays a duel (see feature/duels). Its scored runs go
   *  to the duel, and nothing public — Live now, the activity feed, the
   *  exercise leaderboards — learns which exercise it was, so the opponent
   *  stays anonymous until the duel is settled. */
  duel?: {
    id: string;
  };
  /** Set when the session plays a part of the guild's open recording session
   *  (see feature/guilds/data/guildRecording). The part is generated, so
   *  nothing public links to it by id. A take's score goes onto the guild's
   *  tape; a rehearsal's goes nowhere. */
  recording?: {
    partId: string;
    rehearsal: boolean;
  };
  /** Set when the session is a play-along run of a challenge song (see
   *  feature/challenges): the tab plays one track of the linked Guitar Pro
   *  file at the video's own tempo, the YouTube backing follows it, and the
   *  run's accuracy goes to the board's play-along ranking — nowhere else. */
  challenge?: {
    challengeId: string;
    songId: string;
    youtubeId: string;
    trackIndex: number;
    fingerprint: string;
    offsetMs: number;
    bpm: number;
    durationSec: number;
    /** Score beat → second in the video, from the sync tool. See ChallengePlayAlong. */
    tempoAnchors?: { beat: number; sec: number }[];
    /** A draft the admin plays on trial: the run is judged, never kept. */
    isTrial?: boolean;
    /** The admin may move the video's start during the run and save it. */
    canAdjustSync?: boolean;
  };
  /** Set when the session is a boss fight (see feature/bosses). Its exercise
   *  is generated, so nothing public links to it by id. */
  boss?: {
    id: string;
    /** The furthest phase the session has cleared, 1-based — absent until it
     *  clears one. Its log names it in the activity feed. */
    clearedPhase?: number;
  };
}

/** Which high score a run competes against — one per scored exercise kind. */
export type ExerciseScoreType = "mic" | "click" | "earTraining";

/** A scored run of one exercise, collected so the session summary can place it
 *  on that exercise's leaderboard. */
export interface ScoredRun {
  exerciseId: string;
  exerciseTitle: string;
  score: number;
  scoreType: ExerciseScoreType;
  /** The player's record on this exercise before the session touched it; 0 on a first run. */
  previousBest: number;
  /** Tempo the run was played at; absent on exercises without a metronome. */
  bpm?: number;
}
