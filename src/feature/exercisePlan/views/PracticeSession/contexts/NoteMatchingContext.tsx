import { SHOWN_NOTES_SCORE_FACTOR, useNoteLearnerStore } from "feature/exercisePlan/data/exerises/noteLearner/noteLearnerStore";
import type { AudioRefs } from "hooks/useAudioAnalyzer";
import { createContext, type MutableRefObject, type ReactNode,useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { NOTES } from "utils/audio/noteUtils";
import { getUniformTuningShift } from "utils/audio/tunings";

import { getChordTones } from "../../../chords/chordTones";
import type { HuntPrompt, StrumPattern, TablatureMeasure } from "../../../types/exercise.types";
import { useEarQuizRunStore } from "../helpers/earQuizRunStore";
import type { AlphaTabSource } from "../hooks/alphaTabPassClock";
import type { GameState } from "../hooks/noteMatchingFeedback";
import { useAdvanceOncePerSolve } from "../hooks/useAdvanceOncePerSolve";
import type { ChordHuntState } from "../hooks/useChordHunt";
import { useChordHunt } from "../hooks/useChordHunt";
import type { ClickHuntState } from "../hooks/useClickHunt";
import { useClickHunt } from "../hooks/useClickHunt";
import { useFreePlayFeed } from "../hooks/useFreePlayFeed";
import type { IntervalClickState } from "../hooks/useIntervalClickHunt";
import { useIntervalClickHunt } from "../hooks/useIntervalClickHunt";
import type { LearnModeState } from "../hooks/useLearnModeMatcher";
import type { NoteHuntState } from "../hooks/useNoteHunt";
import { isPromptAnswered, useNoteHunt } from "../hooks/useNoteHunt";
import type { HuntRoundEnd } from "../hooks/useNoteHuntRotation";
import type { NoteJudgement } from "../hooks/useNoteMatching";
import { useNoteMatching } from "../hooks/useNoteMatching";
import type { SlotResult } from "../hooks/useStrummingMatcher";
import { useStrummingMatcher } from "../hooks/useStrummingMatcher";
import type { FillFeed } from "../utils/fillFeed";
import type { FreePlayFrame } from "../utils/freePlay";
import type { LivePitch, ScoringFocus } from "../utils/pitchScoring";
import { summarizeIntonation } from "../utils/pitchScoring";
import type { NoteTiming, RunNote, TimingCounts } from "../utils/timingGrade";
import type { TimingPrecision } from "../utils/timingPrecision";
import { bonusPoints, onTimePercent, summarizeTimingOffsets, timingBonusShare } from "../utils/timingPrecision";

// ── Context value (what subscribing components read) ─────────────────────────

// Three contexts, by how often their values change. A tab run judges several
// notes a second, and every one of them changes the marks and the score — as
// one context that re-rendered every reader, the whole session view among
// them, several times a second for a value it never looked at. So the marks
// and the score each have a context of their own, and this one holds what
// stays put while the notes go by.

/** What the tab draws on its notes — a new value with every note judged. */
interface NoteMarksContextValue {
  hitNotes: Record<string, boolean | number>;
  missedNotes: Record<string, boolean>;
  /** noteKey -> how the hit was timed: grade and where the attack landed. */
  noteTimings: Record<string, NoteTiming>;
}

/** What the HUD counts up — a new value with every note judged. */
interface NoteScoreContextValue {
  gameState: GameState;
  maxPossibleScore: number;
  sessionAccuracy: number;
  /** Hits/misses judged so far (tab + strumming), null for hunts — lets the HUD
   *  tell "nothing played yet" and "mic hears nothing" apart from a real 100% / 0%. */
  sessionStats: { hits: number; misses: number } | null;
}

interface NoteMatchingContextValue {
  /** The bend or release under the cursor, refreshed every matching tick —
   *  read it from a frame loop, it never re-renders anything. */
  livePitchRef: MutableRefObject<LivePitch | null>;
  /** Hits and holds straight from the matching loop, for the tab to draw the
   *  fill from (fillFeed.ts); null where the tab shows React's hits only. */
  fillFeedRef: MutableRefObject<FillFeed> | null;
  /** What the run's score rewards (see pitchScoring.ts). */
  scoringFocus: ScoringFocus;
  currentBeatsElapsedRef: MutableRefObject<number>;
  strumSlotFeedback: Map<number, SlotResult> | undefined;
  /** Live note-hunt state — populated for octave/region/interval modes. */
  noteHunt: NoteHuntState | null;
  /** Live chord-hunt state — populated only for chord-mode exercises. */
  chordHunt: ChordHuntState | null;
  /** Live click-hunt state — populated only for click-mode exercises. */
  clickHunt: ClickHuntState | null;
  /** Live interval-drill state — populated only for intervalClick-mode exercises. */
  intervalClickHunt: IntervalClickState | null;
  /** Cumulative progress for "accumulate" mode hunts (distinct notes completed
   *  across rotations, out of 12) — null in every other mode. */
  chromaticProgress: { found: number; total: number } | null;
  /** Seconds until the hunt target rotates, or null when not rotating. */
  noteHuntSecondsLeft: number | null;
  /** The round length the countdown starts from, or null when not rotating. */
  noteHuntSecondsTotal: number | null;
  /** Rounds of the hunt solved in a row. */
  noteHuntStreak: number;
  /** How the round on screen ended, while it waits for the next target. */
  noteHuntRoundEnd: HuntRoundEnd | null;
  /** Fret window for region-mode note hunts, or null when not in region mode. */
  noteHuntRegion: { startFret: number; endFret: number } | null;
  /** The current round's fret window for any hunt that has one — it can move from
   *  round to round, so a panel draws its board from here rather than from the
   *  exercise's opening window. Null when the hunt spans the whole neck. */
  huntRegion: { startFret: number; endFret: number } | null;
  /** Strings the hunt is restricted to (1 = high e … 6 = low E), or null for the
   *  whole neck. Scopes both detection (which octaves count) and the neck diagram. */
  noteHuntStrings: number[] | null;
  /** Prompt shown instead of the answer (interval mode), or null. */
  customGoalPrompt: HuntPrompt | null;
  /** The live hunt target (note name / chord name). Read this — not a prop —
   *  so it updates through memoized content wrappers when the target rotates. */
  huntTarget: string | null;
  /** Live mic volume (0..1) for the detection waveform. */
  volumeRef: MutableRefObject<number>;
  /** Live detected pitch in Hz (0 = silence) — drives the tab's pitch readout. */
  frequencyRef: MutableRefObject<number>;
  /** Per-string semitone offset from standard tuning (index 0 = string 1 … 5 = string 6). */
  tuningOffsets?: readonly number[];
  /** Manually advance the hunt to the next target (for no-mic practice). */
  advanceHunt: () => void;
  /** Moves a solved round on by itself — once per solve, however many panels
   *  ask (see useAdvanceOncePerSolve). */
  advanceSolvedHunt: () => void;
  /** Whether `advanceHunt` actually leads anywhere — true for every rotating
   *  hunt and for the ones that wait for an answer, false for the fixed-target
   *  drills, where a Next button would be a dead control. */
  canAdvanceHunt: boolean;
  /** Enable the microphone / pitch detection from inside the hunt UI. */
  onEnableMic: () => void;
  /** Toggle an octave as found by hand (no-mic self-check). */
  markNoteHuntOctave: (octave: number) => void;
  /** Toggle a chord tone as found by hand (no-mic self-check). */
  markChordTone: (pitchClass: number) => void;
  /** Register a click on a fretboard cell for click-mode hunts. */
  registerFretClick: (string: number, fret: number) => void;
  /** Register a click on a fretboard cell for the interval drill (root, then interval). */
  registerIntervalClick: (string: number, fret: number) => void;
  /** Learn mode — the tab waits for each note to be played. Null where the
   *  session has no such mode (no tab, mobile, exams). While `enabled`, the hit
   *  marks above are the lesson's, not a scored run's. */
  learn: LearnModeState | null;
  /** The notation view's AlphaTab has just started the tab over (see useNoteMatching). */
  markAlphaTabPassStart: () => void;
  /** The player's measured timing latency for this input path; null = not measured. */
  calibratedLatencyMs: number | null;
  /** The formula latency tab timing falls back to while nothing is measured. */
  estimateLatencyMs: () => number;
}

// ── Imperative handle (what PracticeSession reads in event handlers) ──────────

export interface NoteMatchingSnapshot {
  score: number;
  accuracy: number;
  maxCombo: number;
  maxPossibleScore: number;
  noteTimeline: ("hit" | "miss")[];
  /** Rounds answered in full this run — interval-click hunts only, which pass
   *  an exam on it (see intervalClickExamAccuracy). */
  solvedRounds?: number | null;
  /** Slowest tempo a tab note was scored at this run; null for hunts,
   *  strumming, or a run with nothing scored yet. */
  minScoredBpm?: number | null;
  /** Hits per timing grade over the run; null where timing isn't graded
   *  (hunts, strumming). */
  timing?: TimingCounts | null;
  /** How tightly the run's timed notes sat on the beat; null where timing
   *  isn't graded, or too few notes could be timed. */
  timingPrecision?: TimingPrecision | null;
  /** Share of the run's timed notes that were on time, 0–100 — what an exam's
   *  stars ask of the timing (see accuracyToStars). null where timing isn't
   *  judged: hunts, strumming, pitch-scored exercises, too few timed notes. */
  onTimePct?: number | null;
  /** Pitch-graded notes per intonation grade; null unless the exercise
   *  scores intonation (scoringFocus "pitch"). */
  intonation?: TimingCounts | null;
  /** Every graded tab note of the run in order, loops included — what the
   *  summary charts. null for hunts and strumming. */
  noteLog?: RunNote[] | null;
  /** Where the run's graded bends tended to land (median signed cents, + =
   *  sharp); null unless intonation is scored and enough bends came near. */
  intonationBiasCents?: number | null;
  /** Practice time the run has been scoring over, in ms — the exercise clock
   *  since the score last went to zero. Absent without an exercise clock. */
  runMs?: number;
  /** The mic heard the tab's own playback at some point of the run (see
   *  usePlaybackLeakGuard), so its notes may have scored off the speakers. */
  playbackLeak?: boolean;
}

export interface NoteMatchingHandle {
  resetGame: () => void;
  snapshot: () => NoteMatchingSnapshot;
  /** The mic heard the tab's own playback — the run carries it to the end. */
  markPlaybackLeak?: () => void;
  /** The hidden GP player has just started the tab over (see useNoteMatching). */
  markAlphaTabPassStart?: () => void;
  /** The run's clock ran down (or opened again): the counter ends on the
   *  score with its evenness bonus in, as the run is saved. */
  setRunOver?: (over: boolean) => void;
}

// ── Context ───────────────────────────────────────────────────────────────────

const defaultGameState: GameState = { score: 0, combo: 0, multiplier: 1 };

// Click-hunt exams only (see the mistake-tracking effect below) — 3 wrong
// clicks ends the exam as a failure, regardless of accumulated accuracy.
export const CLICK_EXAM_MISTAKE_LIMIT = 3;

const _fallbackRef = { current: 0 } as MutableRefObject<number>;
const _noPitchRef = { current: null } as MutableRefObject<LivePitch | null>;
const EMPTY_TIMINGS: Record<string, NoteTiming> = {};
const EMPTY_MISSED: Record<string, boolean> = {};

const NoteMarksContext = createContext<NoteMarksContextValue>({
  hitNotes: {},
  missedNotes: {},
  noteTimings: {},
});

const NoteScoreContext = createContext<NoteScoreContextValue>({
  gameState: defaultGameState,
  maxPossibleScore: 0,
  sessionAccuracy: 100,
  sessionStats: null,
});

const NoteMatchingContext = createContext<NoteMatchingContextValue>({
  livePitchRef: _noPitchRef,
  fillFeedRef: null,
  scoringFocus: "timing",
  currentBeatsElapsedRef: _fallbackRef,
  strumSlotFeedback: undefined,
  noteHunt: null,
  chordHunt: null,
  clickHunt: null,
  intervalClickHunt: null,
  chromaticProgress: null,
  noteHuntSecondsLeft: null,
  noteHuntSecondsTotal: null,
  noteHuntStreak: 0,
  noteHuntRoundEnd: null,
  noteHuntRegion: null,
  huntRegion: null,
  noteHuntStrings: null,
  customGoalPrompt: null,
  huntTarget: null,
  volumeRef: _fallbackRef,
  frequencyRef: _fallbackRef,
  tuningOffsets: undefined,
  advanceHunt: () => { /* no-op default */ },
  advanceSolvedHunt: () => { /* no-op default */ },
  canAdvanceHunt: false,
  onEnableMic: () => { /* no-op default */ },
  markNoteHuntOctave: () => { /* no-op default */ },
  markChordTone: () => { /* no-op default */ },
  registerFretClick: () => { /* no-op default */ },
  registerIntervalClick: () => { /* no-op default */ },
  learn: null,
  markAlphaTabPassStart: () => { /* no-op default */ },
  calibratedLatencyMs: null,
  estimateLatencyMs: () => 0,
});

// ── Provider ──────────────────────────────────────────────────────────────────

interface NoteMatchingProviderProps {
  children: ReactNode;
  handleRef: React.MutableRefObject<NoteMatchingHandle | null>;
  // inputs for useNoteMatching
  isPlaying: boolean;
  startTime: number | null;
  /** Playback AudioContext + its start anchor — lets matching follow the audio
   *  clock (what the user hears) instead of the drifting wall clock. */
  audioContext?: AudioContext | null;
  audioStartTime?: number | null;
  /** Which AlphaTab plays the tab, if any — it restarts each pass itself, see useNoteMatching. */
  alphaTabSource?: AlphaTabSource | null;
  effectiveBpm: number;
  rawBpm: number;
  activeTablature: TablatureMeasure[] | null | undefined;
  isMicEnabled: boolean;
  currentExerciseIndex: number;
  speedMultiplier: number;
  getLatencyMs: () => number;
  /** getLatencyMs() without the analysis window, for attack times — tab note matching only. */
  getAttackLatencyMs: () => number;
  /** Measured latency from the timing calibration — tab note matching only. */
  calibratedLatencyMs?: number | null;
  /** What the score rewards beyond hitting the notes — tab exercises only. */
  scoringFocus?: ScoringFocus;
  audioRefs: AudioRefs;
  getAdjustedTargetFreq: (string: number, baseFreq: number) => number;
  // per-string semitone offset from standard tuning, for notes without a real midiNote
  tuningOffsets?: readonly number[];
  // inputs for useStrummingMatcher
  activeStrumPattern: StrumPattern | undefined;
  // input for useNoteHunt (customGoal exercises)
  customGoal: string | undefined;
  // fret window for region-mode note hunts (undefined when not in region mode)
  customGoalRegion: { startFret: number; endFret: number } | undefined;
  // prompt shown instead of the answer (interval mode)
  customGoalPrompt: HuntPrompt | undefined;
  // strings in play for click- and mic-mode hunts (undefined = all 6)
  customGoalStrings: number[] | undefined;
  // which hunt variant the current exercise is (selects the detection hook)
  noteHuntMode: "octaves" | "region" | "interval" | "chord" | "click" | "accumulate" | "intervalClick" | undefined;
  // the hunt offers "show the note on the neck" (noteHuntConfig.pickTargets)
  noteHuntCanShowNotes?: boolean;
  // interval mode: the fret window is only a hint, any octave answers (noteHuntConfig.anyOctave)
  noteHuntAnyOctave?: boolean;
  // interval mode: the answer has to be played in the round, held and in tune (noteHuntConfig.strictAnswer)
  noteHuntStrictAnswer?: boolean;
  // countdown until the note-hunt target rotates (null when not rotating)
  noteHuntSecondsLeft: number | null;
  // the round length that countdown starts from (null when not rotating)
  noteHuntSecondsTotal?: number | null;
  noteHuntStreak?: number;
  noteHuntRoundEnd?: HuntRoundEnd | null;
  // flipped to true once the current hunt goal is fully solved (drives fast-forward)
  solvedRef?: React.MutableRefObject<boolean>;
  // manually advance the hunt to the next target (for no-mic practice)
  onAdvanceHunt: () => void;
  // whether the rotation hook is driving this drill, i.e. whether onAdvanceHunt does anything
  canAdvanceHunt?: boolean;
  // enable the microphone / pitch detection from inside the hunt UI
  onEnableMic: () => void;
  // callback
  onReset: () => void;
  // the exercise clock (practice time, pauses and count-ins excluded) — what a
  // run's length is measured on
  getSessionTimeMs?: () => number;
  // whether the session is running as a journey exam (gates the click-hunt mistake limit)
  isExamMode?: boolean;
  // fired once when a click-hunt exam hits the mistake limit — PracticeSession
  // uses this to abort the exam immediately as a failure
  onExamFail?: () => void;
  // true while the mic is known to hear the tab's own playback — a run that
  // starts over while it still does starts out marked (usePlaybackLeakGuard)
  playbackLeakingRef?: React.MutableRefObject<boolean>;
  // learn mode (see useLearnModeMatcher) — owned by PracticeSession, which also
  // switches the metronome off for it
  learn?: LearnModeState | null;
  // every tab note the moment the matcher settles it (a game mode listening in)
  onNoteJudged?: (judgement: NoteJudgement) => void;
  // the run's clock and every attack, frame by frame — a game mode that
  // judges playing against something other than the tab's notes
  onFreePlay?: (frame: FreePlayFrame) => void;
}

export function NoteMatchingProvider({
  children,
  handleRef,
  isPlaying,
  startTime,
  audioContext,
  audioStartTime,
  alphaTabSource,
  effectiveBpm,
  rawBpm,
  activeTablature,
  isMicEnabled,
  currentExerciseIndex,
  speedMultiplier,
  getLatencyMs,
  getAttackLatencyMs,
  calibratedLatencyMs,
  scoringFocus = "timing",
  audioRefs,
  getAdjustedTargetFreq,
  tuningOffsets,
  activeStrumPattern,
  customGoal,
  customGoalRegion,
  customGoalPrompt,
  customGoalStrings,
  noteHuntMode,
  noteHuntCanShowNotes = false,
  noteHuntAnyOctave = false,
  noteHuntStrictAnswer = false,
  noteHuntSecondsLeft,
  noteHuntSecondsTotal = null,
  noteHuntStreak = 0,
  noteHuntRoundEnd = null,
  solvedRef,
  onAdvanceHunt,
  canAdvanceHunt = false,
  onEnableMic,
  onReset,
  getSessionTimeMs,
  isExamMode = false,
  onExamFail,
  playbackLeakingRef,
  learn = null,
  onNoteJudged,
  onFreePlay,
}: NoteMatchingProviderProps) {
  // Only the plain tab run draws its fill from the matching loop's own steps:
  // hunts, strum patterns and learn mode put other marks on the board.
  const streamFills = !customGoal && !activeStrumPattern && !learn?.enabled;
  const {
    hitNotes,
    missedNotes,
    sessionAccuracy: tabAccuracy,
    sessionStats: tabStats,
    gameState: tabGameState,
    maxCombo,
    maxPossibleScore,
    currentBeatsElapsedRef,
    minScoredBpmRef,
    noteTimings,
    timingCountsRef,
    timingOffsetsRef,
    timedHitsRef,
    intonationCountsRef,
    intonationOffsetsRef,
    runLogRef,
    livePitchRef,
    fillFeedRef,
    settlePendingIntonation,
    resetGame,
    markAlphaTabPassStart,
  } = useNoteMatching({
    isPlaying,
    startTime,
    audioContext,
    audioStartTime,
    alphaTabSource,
    effectiveBpm,
    rawBpm,
    activeTablature,
    isMicEnabled,
    currentExerciseIndex,
    speedMultiplier,
    getLatencyMs,
    getAttackLatencyMs,
    audioRefs,
    getAdjustedTargetFreq,
    tuningOffsets,
    onReset,
    calibratedLatencyMs,
    scoringFocus,
    onNoteJudged,
    streamFills,
  });

  useFreePlayFeed({
    onFreePlay,
    isPlaying,
    startTime,
    audioContext,
    audioStartTime,
    effectiveBpm,
    activeTablature,
    isMicEnabled,
    getLatencyMs,
    calibratedLatencyMs,
    audioRefs,
    tuningOffsets,
  });

  const {
    slotFeedback: strumSlotFeedback,
    gameState: strumGameState,
    sessionAccuracy: strumAccuracy,
    sessionStats: strumStats,
  } = useStrummingMatcher({
    isPlaying,
    startTime,
    bpm: effectiveBpm,
    pattern: activeStrumPattern,
    isMicEnabled,
    audioRefs,
    getLatencyMs,
    getAttackLatencyMs,
    calibratedLatencyMs,
    currentExerciseIndex,
  });

  const isHunt = !!customGoal;
  const isChordHunt = isHunt && noteHuntMode === "chord";
  const isClickHunt = isHunt && noteHuntMode === "click";
  const isIntervalClickHunt = isHunt && noteHuntMode === "intervalClick";
  const isNoteHunt = isHunt && !isChordHunt && !isClickHunt && !isIntervalClickHunt; // octaves / region / interval / accumulate
  const isAccumulatingHunt = isNoteHunt && noteHuntMode === "accumulate";
  // The hidden-answer drills (Interval Hunt, every Degree Hunt): one round, one
  // answer, so they are scored and graded per round rather than per octave.
  const isPromptHunt = isNoteHunt && noteHuntMode === "interval";
  // Note/chord hunts target a bare note name with no string attached, authored as
  // if standard-tuned — on a uniformly detuned guitar (half/whole step down) the
  // pitch that actually needs to come out of the strings shifts by the same amount
  // a tab note would (see getFrequencyFromTab). Alternate tunings with per-string
  // offsets (Drop D, DADGAD, …) have no single shift, so those fall back to 0.
  const huntTuningShift = getUniformTuningShift(tuningOffsets);
  // Stabilise the fret window by its primitive bounds so a fresh object each
  // render doesn't churn the hunt's retarget effect.
  const regionStart = customGoalRegion?.startFret;
  const regionEnd = customGoalRegion?.endFret;
  const fretRange = useMemo<[number, number] | undefined>(
    () => (regionStart !== undefined && regionEnd !== undefined ? [regionStart, regionEnd] : undefined),
    [regionStart, regionEnd],
  );
  // Same treatment for the string scope: keyed by its contents so a fresh array
  // from an exercise spread doesn't retarget the hunt every render.
  const stringsKey = customGoalStrings?.join(",") ?? "";
  const huntStrings = useMemo<number[] | undefined>(
    () => (stringsKey ? stringsKey.split(",").map(Number) : undefined),
    [stringsKey],
  );
  // Every hunt banks its score across rotations; a restart or the next exercise
  // is a new run, so the hunts start their totals over when this key changes.
  const [huntRestarts, setHuntRestarts] = useState(0);
  // The learning hunt can draw the answer on the neck; finds made that way pay a fraction.
  const huntNotesShown = useNoteLearnerStore(state => state.showNotes) && noteHuntCanShowNotes;
  const huntRunKey = `${currentExerciseIndex}:${huntRestarts}`;
  // A window that is only a hint still shows on the neck, but the mic grades
  // the answer as if there were none: every octave of it counts.
  const scoredFretRange = isPromptHunt && noteHuntAnyOctave ? undefined : fretRange;
  const noteEventsRef = audioRefs.noteEventsRef;
  const strictAnswer = useMemo(
    () => (isPromptHunt && noteHuntStrictAnswer ? { noteEventsRef } : null),
    [isPromptHunt, noteHuntStrictAnswer, noteEventsRef],
  );
  const { state: noteHunt, markOctave: markNoteHuntOctave } = useNoteHunt(
    customGoal ?? "",
    audioRefs.frequencyRef,
    audioRefs.volumeRef,
    isMicEnabled && isNoteHunt,
    scoredFretRange,
    huntStrings,
    huntTuningShift,
    isPromptHunt,
    // The question itself, so a fresh round that happens to land on the note
    // still up counts (and clears) as its own round rather than starting solved.
    customGoalPrompt ? `${customGoalPrompt.title}|${customGoalPrompt.subtitle ?? ""}` : undefined,
    huntRunKey,
    // Nothing counts until Start is pressed, and nothing while paused.
    isPlaying,
    huntNotesShown ? SHOWN_NOTES_SCORE_FACTOR : 1,
    strictAnswer,
  );

  // Chord-mode: derive the chord's member pitch classes from its name.
  const chord = useMemo(() => (isChordHunt ? getChordTones(customGoal!) : null), [isChordHunt, customGoal]);
  const { state: chordHunt, markTone: markChordTone } = useChordHunt(
    chord?.tones ?? [],
    chord?.labels ?? [],
    audioRefs.frequencyRef,
    audioRefs.volumeRef,
    isMicEnabled && isChordHunt,
    huntTuningShift,
    huntRunKey,
    isPlaying,
  );

  // Click-mode: no mic, no play/pause gating — clicks always register.
  const { state: clickHunt, registerClick: registerFretClick } = useClickHunt(
    customGoal ?? "",
    regionStart ?? 0,
    regionEnd ?? 12,
    huntStrings,
    huntRunKey,
  );

  // Interval-click mode: the prompt's root lives in customGoalPrompt.title and the
  // note the interval lands on is the hidden customGoal — step 1 and step 2 of the
  // same round. Drills that place the root themselves hand its cell over too.
  const { state: intervalClickHunt, registerClick: registerIntervalClick } = useIntervalClickHunt(
    customGoalPrompt?.title ?? "",
    customGoal ?? "",
    regionStart ?? 0,
    regionEnd ?? 12,
    huntStrings,
    huntRunKey,
    isPlaying,
    isIntervalClickHunt ? customGoalPrompt?.anchor ?? null : null,
  );

  // Exam mode, click-answered hunts only: too many wrong clicks fails the exam
  // outright instead of just diluting accuracy — closes the "brute-force every
  // cell" loophole the untimed, unpenalized click drills otherwise leave open.
  const clickMistakeCount = isIntervalClickHunt ? intervalClickHunt.mistakeCount : clickHunt.mistakeCount;
  const examFailFiredRef = useRef(false);
  useEffect(() => {
    if (!isExamMode || !(isClickHunt || isIntervalClickHunt) || examFailFiredRef.current) return;
    if (clickMistakeCount >= CLICK_EXAM_MISTAKE_LIMIT) {
      examFailFiredRef.current = true;
      onExamFail?.();
    }
  }, [isExamMode, isClickHunt, isIntervalClickHunt, clickMistakeCount, onExamFail]);

  const huntGameState = isChordHunt ? chordHunt.gameState : isClickHunt ? clickHunt.gameState : isIntervalClickHunt ? intervalClickHunt.gameState : noteHunt.gameState;
  const huntMaxScore = isChordHunt ? chordHunt.maxPossibleScore : isClickHunt ? clickHunt.maxPossibleScore : isIntervalClickHunt ? intervalClickHunt.maxPossibleScore : noteHunt.maxPossibleScore;
  const huntMaxCombo = isChordHunt ? chordHunt.maxCombo : isClickHunt ? clickHunt.maxCombo : isIntervalClickHunt ? intervalClickHunt.maxCombo : noteHunt.maxCombo;

  // Whole goal solved? Chord: all tones. Click: every valid position. Interval
  // click: both steps of the round. Interval: found the target once.
  // Octave/region/accumulate: every reachable octave. Reported to the rotation
  // hook so it can fast-forward to the next target.
  const huntComplete = isChordHunt
    ? chordHunt.tones.length > 0 && chordHunt.foundTones.length === chordHunt.tones.length
    : isClickHunt
      ? clickHunt.targetPositions.length > 0 && clickHunt.foundKeys.length >= clickHunt.targetPositions.length
      : isIntervalClickHunt
      ? intervalClickHunt.complete
      : isNoteHunt
        ? noteHuntMode === "interval"
          ? isPromptAnswered(noteHunt)
          : noteHunt.octaves.length > 0 && noteHunt.octaves.every(o => noteHunt.foundOctaves.includes(o))
        : false;
  useEffect(() => {
    if (solvedRef) solvedRef.current = huntComplete;
  }, [huntComplete, solvedRef]);
  const advanceSolvedHunt = useAdvanceOncePerSolve(huntComplete, onAdvanceHunt);

  // Accumulate mode: unlike every other hunt, progress must survive across rotations
  // — each time the CURRENT target is fully solved, bank its pitch class into a
  // running set. Exam accuracy is (distinct notes banked) / 12, not the current
  // target's own found-ratio, so "hit every chromatic note before time runs out"
  // exams score correctly even mid-rotation.
  const [accumulatedNotes, setAccumulatedNotes] = useState<Set<number>>(() => new Set());
  const currentPitchClass = customGoal ? NOTES.indexOf(customGoal) : -1;
  useEffect(() => {
    if (!isAccumulatingHunt || !huntComplete || currentPitchClass < 0) return;
    // Genuine accumulator across renders (history of past targets) — cannot be
    // derived from current props alone, so this isn't the "you might not need
    // an effect" case the rule is built for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccumulatedNotes(prev => (prev.has(currentPitchClass) ? prev : new Set(prev).add(currentPitchClass)));
  }, [isAccumulatingHunt, huntComplete, currentPitchClass]);
  const accumulatedAccuracy = Math.round((accumulatedNotes.size / 12) * 100);

  const huntAccuracy = isChordHunt ? chordHunt.accuracy : isClickHunt ? clickHunt.accuracy : isIntervalClickHunt ? intervalClickHunt.accuracy : isAccumulatingHunt ? accumulatedAccuracy : noteHunt.accuracy;

  const isStrummingExercise = !!activeStrumPattern;
  const gameState = isHunt ? huntGameState : isStrummingExercise ? strumGameState : tabGameState;
  const sessionAccuracy = isHunt ? huntAccuracy : isStrummingExercise ? strumAccuracy : tabAccuracy;
  const sessionStats = isHunt ? (isNoteHunt && !isAccumulatingHunt ? noteHunt.tally : null) : isStrummingExercise ? strumStats : tabStats;
  const effectiveMaxPossibleScore = isHunt ? huntMaxScore : maxPossibleScore;
  const effectiveMaxCombo = isHunt ? huntMaxCombo : maxCombo;


  // Prompt drills count rounds, not octaves; read out here so the memo below can
  // depend on the number rather than on a fresh object every tick.
  const promptRoundsPresented = noteHunt.rounds?.presented ?? null;

  // For the hunts, the timeline is one "hit" per unit found (octave / chord tone)
  // plus a "miss" for each still missing — so the success screen shows real progress.
  // Tab exercises read theirs off the run log when the snapshot is taken.
  const noteTimeline = useMemo((): ("hit" | "miss")[] => {
    if (isChordHunt) {
      const total = chordHunt.tones.length;
      const found = chordHunt.maxCombo;
      return Array.from({ length: total }, (_, i) => (i < found ? "hit" : "miss"));
    }
    if (isClickHunt) {
      const total = clickHunt.targetPositions.length;
      const found = clickHunt.maxCombo;
      return Array.from({ length: total }, (_, i) => (i < found ? "hit" : "miss"));
    }
    if (isIntervalClickHunt) {
      // Two clicks a round, many rounds — so the timeline is the session's clicks
      // themselves (every correct one, then every wrong one) rather than a single
      // prompt's cells, which would say nothing about how the exercise went.
      const found = intervalClickHunt.correctClicks;
      const total = found + intervalClickHunt.mistakeCount;
      return Array.from({ length: total }, (_, i) => (i < found ? "hit" : "miss"));
    }
    if (isNoteHunt) {
      // Prompt drills: one mark per round the session asked, not per octave of
      // the note that happened to be up when it ended.
      const total = promptRoundsPresented ?? noteHunt.octaves.length;
      const found = noteHunt.maxCombo;
      return Array.from({ length: total }, (_, i) => (i < found ? "hit" : "miss"));
    }
    return [];
  }, [
    isChordHunt, chordHunt.tones.length, chordHunt.maxCombo,
    isClickHunt, clickHunt.targetPositions.length, clickHunt.maxCombo,
    isIntervalClickHunt, intervalClickHunt.correctClicks, intervalClickHunt.mistakeCount,
    isNoteHunt, noteHunt.octaves.length, noteHunt.maxCombo, promptRoundsPresented,
  ]);

  // Always-current ref so snapshot() never reads stale closure values
  const latestRef = useRef<NoteMatchingSnapshot>({ score: 0, accuracy: 100, maxCombo: 0, maxPossibleScore: 0, noteTimeline: [] });
  latestRef.current = {
    score: gameState.score, accuracy: sessionAccuracy, maxCombo: effectiveMaxCombo, maxPossibleScore: effectiveMaxPossibleScore, noteTimeline,
    solvedRounds: isIntervalClickHunt ? intervalClickHunt.solvedRounds : null,
  };

  // Where the exercise clock stood when the score last went to zero. The clock
  // only runs while the session plays — scoring needs it running — so the gap to
  // it is the stretch of play the score was earned over.
  const getSessionTimeRef = useRef(getSessionTimeMs);
  useEffect(() => { getSessionTimeRef.current = getSessionTimeMs; }, [getSessionTimeMs]);
  const runStartMsRef = useRef(0);
  // Whether the mic heard the tab's own playback during this run.
  const runPlaybackLeakRef = useRef(false);
  const markRunStart = useCallback(() => {
    runStartMsRef.current = getSessionTimeRef.current?.() ?? 0;
    // Starting over doesn't take the speakers away: still heard, still marked.
    runPlaybackLeakRef.current = playbackLeakingRef?.current ?? false;
    // The listening quizzes keep their run outside this context; it starts over with ours.
    useEarQuizRunStore.getState().reset();
  }, [playbackLeakingRef]);
  // A new exercise starts its own run, on whatever time its clock resumes from.
  useEffect(markRunStart, [currentExerciseIndex, markRunStart]);

  // The evenness bonus the counter ends on once the run is over (see
  // setRunOver), so the last number on it is the one the run is saved with.
  const [counterBonusShare, setCounterBonusShare] = useState(0);
  const runOverRef = useRef(false);

  const resetGameAndProgress = useCallback(() => {
    resetGame();
    setAccumulatedNotes(new Set());
    setHuntRestarts(n => n + 1);
    examFailFiredRef.current = false;
    markRunStart();
  }, [resetGame, markRunStart]);

  // An even hand adds a little on top (see timingBonusShare). Only where timing
  // is what the run is scored on, and never shown apart from the score.
  const runBonusShare = (): number => {
    if (isHunt || isStrummingExercise || scoringFocus === "pitch") return 0;
    const counts = timingCountsRef.current;
    return timingBonusShare(timingOffsetsRef.current, counts[1] + counts[2] + counts[3]);
  };

  // Populate the imperative handle on every render — safe, it's just a ref assignment
  handleRef.current = {
    resetGame: () => {
      runOverRef.current = false;
      setCounterBonusShare(0);
      resetGameAndProgress();
    },
    setRunOver: (over) => {
      runOverRef.current = over;
      setCounterBonusShare(over ? runBonusShare() : 0);
    },
    markAlphaTabPassStart,
    markPlaybackLeak: () => {
      runPlaybackLeakRef.current = true;
    },
    // The tempo ref is read live: hits land in the RAF loop between renders.
    snapshot: () => {
      // A run summed up while its last note still rings: bank that note now,
      // or a pitch-scored run would end short of it.
      const scoresIntonation = scoringFocus === "pitch" && !isHunt && !isStrummingExercise;
      const liveScore = scoresIntonation ? settlePendingIntonation() : null;
      const intonationCounts = { ...intonationCountsRef.current };
      const hasIntonation = intonationCounts[1] + intonationCounts[2] + intonationCounts[3] > 0;
      // The whole run, loops included — the tab's own hit marks only ever
      // hold the pass being played.
      const noteLog = isHunt ? null : runLogRef.current.map((note) => ({ ...note }));
      const sessionMs = getSessionTimeRef.current?.();
      const baseScore = liveScore ?? latestRef.current.score;
      const bonusShare = runBonusShare();
      // Played on past the clock: the counter catches up with what is saved.
      if (runOverRef.current) setCounterBonusShare(bonusShare);
      return {
        ...latestRef.current,
        score: baseScore + bonusPoints(baseScore, bonusShare),
        ...(noteLog && { noteTimeline: noteLog.map((note): "hit" | "miss" => (note.hit ? "hit" : "miss")), noteLog }),
        minScoredBpm: isHunt || isStrummingExercise ? null : minScoredBpmRef.current,
        timing: isHunt || isStrummingExercise ? null : { ...timingCountsRef.current },
        timingPrecision: isHunt || isStrummingExercise ? null : summarizeTimingOffsets(timingOffsetsRef.current),
        onTimePct: isHunt || isStrummingExercise || scoringFocus === "pitch" ? null : onTimePercent(timedHitsRef.current),
        intonation: isHunt || isStrummingExercise || scoringFocus !== "pitch" || !hasIntonation ? null : intonationCounts,
        intonationBiasCents: isHunt || isStrummingExercise || scoringFocus !== "pitch"
          ? null
          : summarizeIntonation(intonationOffsetsRef.current)?.biasCents ?? null,
        // A clock that reads below the mark was restarted under the run, so
        // everything on it belongs to this run.
        ...(sessionMs !== undefined && {
          runMs: sessionMs >= runStartMsRef.current ? sessionMs - runStartMsRef.current : sessionMs,
        }),
        playbackLeak: runPlaybackLeakRef.current,
      };
    },
  };

  // The clock is off in learn mode, so what the scored run left behind (marks
  // from before it was switched on) is not the lesson's to show.
  const isLearning = !!learn?.enabled && !isHunt && !isStrummingExercise;

  const learnHitNotes = learn?.hitNotes;
  const marks = useMemo<NoteMarksContextValue>(
    () => ({
      hitNotes: isLearning && learnHitNotes ? learnHitNotes : hitNotes,
      missedNotes: isLearning ? EMPTY_MISSED : missedNotes,
      noteTimings: isHunt || isStrummingExercise || isLearning ? EMPTY_TIMINGS : noteTimings,
    }),
    [hitNotes, missedNotes, noteTimings, learnHitNotes, isLearning, isHunt, isStrummingExercise],
  );

  // Stats arrive as a fresh object from the hunts' and the strum matcher's own
  // state; keyed by their numbers, the score only changes when one of them does.
  const statHits = sessionStats?.hits ?? null;
  const statMisses = sessionStats?.misses ?? null;
  const score = useMemo<NoteScoreContextValue>(
    () => ({
      gameState: counterBonusShare > 0
        ? { ...gameState, score: gameState.score + bonusPoints(gameState.score, counterBonusShare) }
        : gameState,
      maxPossibleScore: effectiveMaxPossibleScore,
      sessionAccuracy,
      sessionStats: statHits === null || statMisses === null ? null : { hits: statHits, misses: statMisses },
    }),
    [gameState, counterBonusShare, effectiveMaxPossibleScore, sessionAccuracy, statHits, statMisses],
  );

  const value = useMemo<NoteMatchingContextValue>(
    () => ({
      learn,
      currentBeatsElapsedRef, strumSlotFeedback,
      livePitchRef,
      fillFeedRef: streamFills ? fillFeedRef : null,
      scoringFocus,
      noteHunt: isNoteHunt ? noteHunt : null,
      chordHunt: isChordHunt ? chordHunt : null,
      clickHunt: isClickHunt ? clickHunt : null,
      intervalClickHunt: isIntervalClickHunt ? intervalClickHunt : null,
      chromaticProgress: isAccumulatingHunt ? { found: accumulatedNotes.size, total: 12 } : null,
      noteHuntSecondsLeft: isHunt ? noteHuntSecondsLeft : null,
      noteHuntSecondsTotal: isHunt ? noteHuntSecondsTotal : null,
      noteHuntStreak: isHunt ? noteHuntStreak : 0,
      noteHuntRoundEnd: isHunt ? noteHuntRoundEnd : null,
      noteHuntRegion: isNoteHunt && fretRange ? { startFret: fretRange[0], endFret: fretRange[1] } : null,
      huntRegion: isHunt && fretRange ? { startFret: fretRange[0], endFret: fretRange[1] } : null,
      noteHuntStrings: isNoteHunt ? (huntStrings ?? null) : null,
      customGoalPrompt: isHunt ? (customGoalPrompt ?? null) : null,
      huntTarget: isHunt ? (customGoal ?? null) : null,
      volumeRef: audioRefs.volumeRef,
      frequencyRef: audioRefs.frequencyRef,
      tuningOffsets,
      advanceHunt: onAdvanceHunt,
      advanceSolvedHunt,
      canAdvanceHunt,
      onEnableMic,
      markNoteHuntOctave,
      markChordTone,
      registerFretClick,
      registerIntervalClick,
      markAlphaTabPassStart,
      calibratedLatencyMs: calibratedLatencyMs ?? null,
      estimateLatencyMs: getLatencyMs,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [learn, livePitchRef, fillFeedRef, streamFills, scoringFocus, strumSlotFeedback, isNoteHunt, noteHunt, isChordHunt, chordHunt, isClickHunt, clickHunt, isIntervalClickHunt, intervalClickHunt, registerIntervalClick, isAccumulatingHunt, accumulatedNotes, isHunt, noteHuntSecondsLeft, noteHuntSecondsTotal, noteHuntStreak, noteHuntRoundEnd, fretRange, huntStrings, customGoalPrompt, customGoal, tuningOffsets, onAdvanceHunt, advanceSolvedHunt, canAdvanceHunt, onEnableMic, markNoteHuntOctave, markChordTone, registerFretClick, markAlphaTabPassStart, calibratedLatencyMs, getLatencyMs],
  );

  return (
    <NoteMatchingContext.Provider value={value}>
      <NoteScoreContext.Provider value={score}>
        <NoteMarksContext.Provider value={marks}>
          {children}
        </NoteMarksContext.Provider>
      </NoteScoreContext.Provider>
    </NoteMatchingContext.Provider>
  );
}

// ── Consumer hook ─────────────────────────────────────────────────────────────

/** Everything about the run that stays put while its notes are judged. */
export function useNoteMatchingContext() {
  return useContext(NoteMatchingContext);
}

/** The notes' hit, miss and timing marks. Re-renders its reader with every note judged. */
export function useNoteMarks() {
  return useContext(NoteMarksContext);
}

/** Score, combo and accuracy. Re-renders its reader with every note judged. */
export function useNoteScore() {
  return useContext(NoteScoreContext);
}
