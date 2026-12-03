import type { DuelCategory } from "feature/duels/data/duelCategories";
import {
  DUEL_CATEGORIES,
  normalizeDuelCategories,
} from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import {
  DUEL_DEFAULT_LEAGUE,
  DUEL_LEAGUES,
} from "feature/duels/data/duelLeagues";
import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { isClickAnsweredMode } from "feature/exercisePlan/utils/huntModes";

/**
 * The exercises a duel can draw — the owner's pick (2026-10-13), hand-listed
 * rather than filtered, so a new exercise never slips into ranked play by
 * accident. Every one produces a score both players can be compared on:
 *
 * - technique: tab drills graded by the mic, note by note against the part —
 *   the spider family, every finger permutation, legato, picking, string
 *   skipping and scale runs, and the Riff Vault riffs;
 * - theory: the whole-neck click hunts and the whole-neck interval clicks;
 * - hearing: the listening quizzes, scored per answer (see earQuizRunStore).
 *
 * The mic note hunts (All Notes, Intervals, In a Region) left the pool on
 * 2026-11-18, on the owner's call. Duels already drawn with one stay playable:
 * see `getDuelExercise`.
 *
 * Ids only: they are keys in Firestore and never change (renames touch the
 * title), so a duel stored months ago still resolves its exercise.
 *
 * Grouped (2026-12-03, from player feedback): a player picks the groups they
 * are willing to duel in, two players are paired only when their picks
 * overlap, and the draw takes a group first, then an exercise inside it — so a
 * player without a guitar at hand can stick to the fretboard and the ear.
 * The groups themselves live in `duelCategories`.
 *
 * Widened (2026-12-03): the draw takes a group first, so the small groups were
 * repeating the same three exercises every fifth duel. The ear group gained
 * the harder interval and mode quizzes, the fretboard the box hunts and
 * interval clicks, the riffs the last Riff Vault riff, and fingers and picking
 * a few drills that aren't a permutation or a scale run.
 *
 * Leagues (2026-12-03, owner): the player picks their level — easy, medium or
 * hard — and meets only players in the same league, on that league's
 * exercises. Mostly each exercise's own difficulty decides its league; the
 * easy league took in the basic drills, click hunts and quizzes it needed
 * (beginner ones included). Where the catalogue has too few of a level, a
 * league borrows from the one next to it: the hard league plays the medium
 * Riff Vault riffs (there are no hard ones yet), a few of the toughest spider
 * drills and the whole-neck naturals. An exercise keeps one group in every
 * league it is in.
 */
export const DUEL_POOL_BY_LEAGUE: Record<
  DuelLeague,
  Record<DuelCategory, readonly string[]>
> = {
  easy: {
    fingers: [
      "spider_one_string",
      "finger_independence_1a",
      "finger_pair_dyads",
      "jp_stretching",
      "spider_chromatics",
    ],
    picking: [
      "alternate_picking_pentatonic_a_positions",
      "string_skipping_two_notes",
      "pentatonic_string_crossing_3",
      "pentatonic_box1_up_down",
      "hammer_on_pentatonic_run",
      "pull_off_pentatonic_run",
      "high_register_bends",
    ],
    riffs: [
      "seven_nation_army_riff_preview",
      "shuffle_boogie_riff",
      "down_picking_doom_pulse",
      "palm_mute_chug_and_stab",
      "power_chord_stops_and_rests",
    ],
    fretboard: [
      "fret_click_d_full",
      "fret_click_g_full",
      "fret_click_b_full",
      "fret_click_high_e_full",
      "fret_click_octaves_dg_open",
      "interval_click_minor_3rd",
      "interval_click_major_3rd",
      "interval_click_perfect_5th",
    ],
    ear: [
      "ear_chord_major_or_minor",
      "ear_chord_quality_basics",
      "ear_interval_basics",
      "ear_interval_seconds",
      "ear_interval_thirds",
    ],
  },
  medium: {
    // Spider and chromatic drills, and every finger permutation
    fingers: [
      "spider_x",
      "spider_x_extended",
      "spider_basic",
      "spider_string_skipping",
      "chromatic_accents",
      "chromatic_spider_walk",
      "pinky_power_drill",
      "spider_permutation_1234",
      "spider_permutation_1243",
      "spider_permutation_1324",
      "spider_permutation_1342",
      "spider_permutation_1423",
      "spider_permutation_1432",
      "spider_permutation_2134",
      "spider_permutation_2143",
      "spider_permutation_2314",
      "spider_permutation_2341",
      "spider_permutation_2413",
      "spider_permutation_2431",
      "spider_permutation_3124",
      "spider_permutation_3142",
      "spider_permutation_3214",
      "spider_permutation_3241",
      "spider_permutation_3412",
      "spider_permutation_3421",
      "spider_permutation_4123",
      "spider_permutation_4132",
      "spider_permutation_4213",
      "spider_permutation_4231",
      "spider_permutation_4312",
      "spider_permutation_4321",
    ],
    picking: [
      "alternate_picking_cross_string",
      "major_scale_groups_of_four",
      "major_scale_three_notes_per_string",
      "major_scale_in_thirds",
      "pentatonic_diagonal_position_shifts",
      "legato_sextuplets_4_5_7",
    ],
    riffs: [
      "crazy_train_riff_preview",
      "master_of_puppets_riff_preview",
      "sweet_child_o_mine_riff_preview",
      "thunderstruck_riff_preview",
      "blues_twelve_bar_shuffle_a",
      "metal_gallop",
    ],
    // Find it on the neck — clicked, no mic
    fretboard: [
      "fret_click_whole_natural",
      "fret_click_box_0_4",
      "fret_click_box_4_8",
      "interval_click_box_0_4",
      "interval_click_box_5_9",
      "interval_click_inversion_pairs",
    ],
    // Listening quizzes — clicked, no mic
    ear: [
      "ear_progression_basics",
      "ear_interval_pillars",
      "ear_interval_seconds_thirds",
      "ear_interval_blend",
      "ear_mode_basics",
    ],
  },
  hard: {
    fingers: [
      "speed_burst_chromatic_blitz",
      "spider_stairs_hard",
      "fret_stretch_drill",
      "spider_x_extended",
      "chromatic_spider_walk",
    ],
    picking: [
      "economy_picking_angular",
      "string_skipping_basic",
      "legato_hammer_pull_run",
      "legato_continuous_flow",
      "metal_tremolo_picking",
      "string_skipping_melodic",
      "string_skipping_arpeggios",
      "string_skipping_major_scale",
    ],
    riffs: [
      "master_of_puppets_riff_preview",
      "crazy_train_riff_preview",
      "thunderstruck_riff_preview",
      "sweet_child_o_mine_riff_preview",
      "metal_gallop",
    ],
    fretboard: [
      "fret_click_whole_chromatic",
      "fret_click_whole_natural",
      "fret_click_box_8_12",
      "interval_click_whole_fretboard",
      "interval_click_box_8_12",
    ],
    ear: [
      "ear_chord_quality_advanced",
      "ear_progression_advanced",
      "ear_interval_sixths_sevenths",
      "ear_interval_all_twelve",
      "ear_interval_harmonic",
      "ear_mode_advanced",
    ],
  },
};

/** Every exercise any league draws, each once, in the order above. */
export const DUEL_EXERCISE_IDS: readonly string[] = [
  ...new Set(
    DUEL_LEAGUES.flatMap((league) =>
      DUEL_CATEGORIES.flatMap(
        (category) => DUEL_POOL_BY_LEAGUE[league][category],
      ),
    ),
  ),
];

const byId = new Map(
  exercisesAgregat.map((exercise) => [exercise.id, exercise]),
);

/** The pool as exercises, in the order above. Ids that no longer resolve drop out. */
export const DUEL_POOL: Exercise[] = DUEL_EXERCISE_IDS.map((id) =>
  byId.get(id),
).filter((exercise): exercise is Exercise => !!exercise);

const POOL_IDS = new Set<string>(DUEL_EXERCISE_IDS);

export const isDuelExercise = (exerciseId: string): boolean =>
  POOL_IDS.has(exerciseId);

/**
 * The exercise a stored duel was drawn with — from the whole catalogue, not
 * just the pool, so a duel keeps its title (and stays playable) after its
 * exercise leaves the pool. Drawing stays inside the pool: see `drawDuelExercise`.
 */
export const getDuelExercise = (exerciseId: string): Exercise | null =>
  byId.get(exerciseId) ?? null;

/**
 * Which score a duel run is judged on:
 * - "quiz": the listening quizzes — right answers minus wrong ones, clicked;
 * - "click": click hunts — the hunt's own score, clicked on the neck;
 * - "earTraining": Play by Ear — notes found by ear, heard by the mic;
 * - "mic": everything else — the mic score of the note matcher.
 */
export type DuelScoreKind = "mic" | "earTraining" | "click" | "quiz";

export const duelScoreKind = (
  exercise: Pick<Exercise, "riddleConfig" | "earQuizConfig" | "noteHuntConfig">,
): DuelScoreKind => {
  if (exercise.earQuizConfig) return "quiz";
  if (isClickAnsweredMode(exercise.noteHuntConfig?.mode)) return "click";
  if (exercise.riddleConfig?.mode === "sequenceRepeat") return "earTraining";
  return "mic";
};

/** Whether a run of this exercise needs the microphone on to score at all. */
export const duelNeedsMic = (
  exercise: Pick<Exercise, "riddleConfig" | "earQuizConfig" | "noteHuntConfig">,
): boolean => {
  const kind = duelScoreKind(exercise);
  return kind === "mic" || kind === "earTraining";
};

// An exercise in two leagues sits in the same group in both (duelPool.test),
// so the first one listed is the one.
const CATEGORY_OF = new Map<string, DuelCategory>(
  [...DUEL_LEAGUES]
    .reverse()
    .flatMap((league) =>
      DUEL_CATEGORIES.flatMap((category) =>
        DUEL_POOL_BY_LEAGUE[league][category].map(
          (id) => [id, category] as const,
        ),
      ),
    ),
);

/** The group an exercise is drawn from, or null for one that has left the pool. */
export const duelCategoryOf = (exerciseId: string): DuelCategory | null =>
  CATEGORY_OF.get(exerciseId) ?? null;

/** The exercises a group draws from in a league, in the order above. */
export const duelCategoryPool = (
  category: DuelCategory,
  league: DuelLeague = DUEL_DEFAULT_LEAGUE,
): Exercise[] =>
  DUEL_POOL_BY_LEAGUE[league][category]
    .map((id) => byId.get(id))
    .filter((exercise): exercise is Exercise => !!exercise);

/** Every exercise a league draws from, group by group. */
export const duelLeaguePool = (league: DuelLeague): Exercise[] =>
  DUEL_CATEGORIES.flatMap((category) => duelCategoryPool(category, league));

/**
 * The exercise a new duel is played on, from the league both players are in:
 * a group first, evenly among the ones both picked, then an exercise inside
 * it. Group first, so the 24 finger permutations don't drown out the five ear
 * quizzes for a player who picked both.
 */
export const drawDuelExercise = (
  categories: readonly DuelCategory[] = DUEL_CATEGORIES,
  league: DuelLeague = DUEL_DEFAULT_LEAGUE,
  random: () => number = Math.random,
): Exercise => {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const groups = normalizeDuelCategories(categories).filter(
    (category) => duelCategoryPool(category, league).length > 0,
  );
  if (groups.length > 0) return pick(duelCategoryPool(pick(groups), league));
  const leaguePool = duelLeaguePool(league);
  return pick(leaguePool.length > 0 ? leaguePool : DUEL_POOL);
};
