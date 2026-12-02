import type { IntervalDefinition } from "feature/exercisePlan/intervals/intervalDefinitions";
import { intervalsByIds, noteAtInterval } from "feature/exercisePlan/intervals/intervalDefinitions";
import type { NeckCell } from "feature/exercisePlan/intervals/intervalShapes";
import type { FretWindow } from "feature/exercisePlan/intervals/intervalWindows";
import { pickGivenRoot, pickIntervalWindow, windowFitsInterval } from "feature/exercisePlan/intervals/intervalWindows";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { NOTES } from "utils/audio/noteUtils";

/** Natural notes only — the roots beginners can name without translating a sharp first. */
export const NATURAL_ROOTS = ["C", "D", "E", "F", "G", "A", "B"];
/** Every pitch class, sharps included — for the drills that stop holding hands. */
export const ALL_ROOTS = [...NOTES];

/** Window a root placed by the game sits in when the drill doesn't set one: wide
 *  enough for both shapes of an interval, which always lie six frets apart. */
const GIVEN_ROOT_WINDOW_FRETS = 6;

/** Re-rolls before a drill gives up looking for a root/interval pair its fixed
 *  region can answer. Every shipped drill finds one within a few tries. */
const MAX_ROLLS = 50;

export interface IntervalClickConfig {
  id: string;
  title: string;
  description: string;
  addedAt: string;
  difficulty: Exercise["difficulty"];
  timeInMinutes: number;
  /** Length as a learning-path exam, when shorter than practice. */
  examTimeInMinutes?: number;
  region: { startFret: number; endFret: number };
  /**
   * Confines every round to a fresh window this many frets wide, drawn inside
   * `region` so it holds both the root and the answer within a hand's reach.
   * Omitted = the whole of `region` every round.
   */
  windowFrets?: number;
  /**
   * The game places the root on the neck itself and the player only clicks the
   * interval: one click a round instead of two. The root is always one the
   * interval can be answered from with either of its shapes, and the window
   * (`windowFrets`, 6 when omitted) holds all of them.
   */
  rootGiven?: boolean;
  /** Strings in play (1 = high e … 6 = low E). Omitted = all six. */
  strings?: number[];
  /** Interval ids from intervalDefinitions, e.g. ["m3", "M3", "P5"]. */
  intervalIds: string[];
  roots?: string[];
  rotateSeconds: number;
  instructions: string[];
  tips: string[];
  whyItMatters: string;
}

interface IntervalPrompt {
  root: string;
  interval: IntervalDefinition;
  /** The note the interval lands on — the answer, never shown until it's found. */
  target: string;
  /** The frets this round is played in. */
  region: FretWindow;
  /** Where the root sits, when the game places it. */
  anchor?: NeckCell;
}

const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

type RollConfig = Pick<IntervalClickConfig, "region" | "windowFrets" | "strings" | "rootGiven">;

/** The whole configured region, or a fresh narrow window inside it that fits the round. */
function rollRegion(
  { region, windowFrets, strings }: RollConfig,
  root: string,
  target: string,
  previous?: FretWindow,
): FretWindow {
  if (!windowFrets) return region;
  const window = pickIntervalWindow(root, target, windowFrets, strings, previous);
  // Windows are drawn across frets 0–12; keep only ones inside the drill's own region.
  return window.startFret >= region.startFret && window.endFret <= region.endFret ? window : region;
}

/** The round's frets and, for a drill that places it, the root — or null when
 *  this root/interval pair has no real shape inside the drill's region. */
function placeRound(
  config: RollConfig,
  root: string,
  target: string,
  previous?: IntervalPrompt,
): Pick<IntervalPrompt, "region" | "anchor"> | null {
  if (config.rootGiven) {
    const given = pickGivenRoot(root, target, config.windowFrets ?? GIVEN_ROOT_WINDOW_FRETS, config.strings, previous?.anchor);
    if (!given) return null;
    const { window } = given;
    const inside = window.startFret >= config.region.startFret && window.endFret <= config.region.endFret;
    return inside ? { region: window, anchor: given.anchor } : null;
  }
  const region = rollRegion(config, root, target, previous?.region);
  return windowFitsInterval(region, root, target, config.strings) ? { region } : null;
}

function rollPrompt(
  config: RollConfig,
  roots: string[],
  intervals: IntervalDefinition[],
  previous?: IntervalPrompt,
): IntervalPrompt {
  const pairs = roots.length * intervals.length;
  // A drill that moves its window should move it every round; a pair whose only
  // fitting window is the last one is kept in reserve while another pair is tried.
  const movesWindow = !!config.windowFrets && !config.rootGiven;
  let repeat: IntervalPrompt | null = null;
  let fallback: IntervalPrompt | null = null;
  for (let attempt = 0; attempt < MAX_ROLLS; attempt++) {
    const root = pick(roots);
    const interval = pick(intervals);
    if (pairs > 1 && root === previous?.root && interval.id === previous?.interval.id) continue;
    const target = noteAtInterval(root, interval.semitones);
    const placed = placeRound(config, root, target, previous);
    if (!placed) {
      fallback ??= { root, interval, target, region: config.region };
      continue;
    }
    const prompt = { root, interval, target, ...placed };
    if (!movesWindow || placed.region.startFret !== previous?.region.startFret) return prompt;
    repeat ??= prompt;
  }
  // Only a drill with a region too small for any of its intervals ends up past
  // the reserve; the round still plays, on the drill's whole region.
  return (
    repeat ??
    fallback ?? {
      root: roots[0],
      interval: intervals[0],
      target: noteAtInterval(roots[0], intervals[0].semitones),
      region: config.region,
    }
  );
}

/**
 * Builds one interval click drill. Every variant is the same game — only the
 * fret window, the string scope, the interval pool and who places the root
 * change — so they all share this factory instead of copying the config around.
 *
 * Two clicks a round by default: the player places a root, then clicks the
 * interval above it. With `rootGiven` the game places the root and a round is
 * the interval alone.
 *
 * The prompt (root + interval name, and the placed root's cell) lives in
 * `customGoalPrompt`; the note the interval actually lands on is the hidden
 * `customGoal`, which is what the click tracking scores against. See
 * useIntervalClickHunt / IntervalClickPanel.
 */
export function createIntervalClickExercise(config: IntervalClickConfig): Exercise {
  const intervals = intervalsByIds(config.intervalIds);
  const roots = config.roots ?? NATURAL_ROOTS;

  // Module-level per exercise: the prompt has to survive re-renders and stay put
  // between rotations, exactly like the other rotating hunts.
  let current = rollPrompt(config, roots, intervals);

  const promptFor = (prompt: IntervalPrompt) => ({
    title: prompt.root,
    subtitle: `${prompt.interval.name} ↑`,
    ...(prompt.anchor ? { anchor: prompt.anchor } : {}),
  });

  return {
    id: config.id,
    addedAt: config.addedAt,
    isHiddenFromLanding: true,
    title: config.title,
    description: config.description,
    difficulty: config.difficulty,
    category: "theory",
    timeInMinutes: config.timeInMinutes,
    ...(config.examTimeInMinutes ? { examTimeInMinutes: config.examTimeInMinutes } : {}),
    instructions: config.instructions,
    tips: config.tips,
    whyItMatters: config.whyItMatters,
    metronomeSpeed: null,
    relatedSkills: ["music_theory"],
    disableBackingTrack: true,
    disableMic: true,
    customGoal: current.target,
    customGoalPrompt: promptFor(current),
    customGoalDescription: config.rootGiven
      ? "Click the interval above the root on the neck"
      : "Click one root, then the interval measured from that spot",
    customGoalRegion: current.region,
    customGoalStrings: config.strings,
    rollHuntTarget: () => {
      current = rollPrompt(config, roots, intervals, current);
      return { goal: current.target, prompt: promptFor(current), region: current.region };
    },
    noteHuntConfig: {
      rotateSeconds: config.rotateSeconds,
      mode: "intervalClick",
      roundVerdict: true,
      ...(config.rootGiven ? { rootGiven: true } : {}),
    },
  };
}
