import type {
  Exercise,
  ExercisePlan,
  SongPracticeMode,
} from "feature/exercisePlan/types/exercise.types";
import { songToExercise } from "feature/exercisePlan/utils/songToExercise";
import type { LastPracticedMap } from "feature/rotation/types/rotation.types";

import type { CalendarItem, PracticeArea } from "../types/calendar.types";
import { toDateKey } from "./calendarDates";
import { categoryToArea } from "./planner";

/** Plan-item id of a slot that plays no catalog exercise (a custom slot, a roadmap step with nothing linked). */
export const CALENDAR_EXERCISE_PREFIX = "calendar-";

export const newItemId = () =>
  `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** How long one slot set by hand may be, in whole minutes. */
export const MIN_SLOT_MINUTES = 1;
export const MAX_SLOT_MINUTES = 180;

const MAX_NOTE_LENGTH = 140;

/**
 * A routine's items as slots of one day, in its order and at its lengths.
 * Songs stay songs; an exercise outside the catalog (one of the player's own)
 * has nothing to resolve to later, so it comes over as a custom slot carrying
 * its name and description.
 */
export const planToItems = (
  plan: Pick<ExercisePlan, "exercises">,
  catalog: ReadonlyMap<string, Exercise>,
): CalendarItem[] =>
  plan.exercises.map((exercise): CalendarItem => {
    const base: Pick<
      CalendarItem,
      "id" | "minutes" | "role" | "auto" | "done"
    > = {
      id: newItemId(),
      minutes: Math.min(
        MAX_SLOT_MINUTES,
        Math.max(MIN_SLOT_MINUTES, Math.round(exercise.timeInMinutes)),
      ),
      role: "main",
      auto: false,
      done: false,
    };
    const { songData } = exercise;
    if (songData) {
      return {
        ...base,
        kind: "song",
        area: "songs",
        song: {
          id: songData.songId,
          title: songData.title,
          artist: songData.artist,
          ...(songData.coverUrl && { coverUrl: songData.coverUrl }),
        },
        ...(songData.mode && { songMode: songData.mode }),
      };
    }
    const area = categoryToArea(exercise.category);
    if (catalog.has(exercise.id)) {
      return { ...base, kind: "exercise", area, exerciseId: exercise.id };
    }
    const note = exercise.description?.trim().slice(0, MAX_NOTE_LENGTH);
    return {
      ...base,
      kind: "custom",
      area,
      title: exercise.title,
      ...(note && { note }),
    };
  });

export const sumMinutes = (items: Pick<CalendarItem, "minutes">[]) =>
  items.reduce((sum, item) => sum + item.minutes, 0);

/** How long a routine plays, breaks between its items included. */
export const planMinutes = (plan: Pick<ExercisePlan, "exercises">) =>
  Math.max(
    MIN_SLOT_MINUTES,
    Math.round(
      plan.exercises.reduce(
        (sum, exercise) =>
          sum + exercise.timeInMinutes + (exercise.breakAfter ?? 0),
        0,
      ),
    ),
  );

const exerciseArea = (exercise: Exercise): PracticeArea =>
  exercise.songData ? "songs" : categoryToArea(exercise.category);

/**
 * A whole routine as one slot: it plays as the routine itself — its breaks,
 * rests and the player's own exercises — and is ticked off when that session
 * ends. The area is the one the routine spends most of its time on.
 */
export const planToSlot = (
  plan: Pick<ExercisePlan, "id" | "title" | "exercises">,
): CalendarItem => {
  const byArea = new Map<PracticeArea, number>();
  plan.exercises.forEach((exercise) => {
    const area = exerciseArea(exercise);
    byArea.set(area, (byArea.get(area) ?? 0) + exercise.timeInMinutes);
  });
  const area =
    [...byArea.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "technique";
  return {
    id: newItemId(),
    kind: "plan",
    area,
    minutes: planMinutes(plan),
    role: "main",
    auto: false,
    done: false,
    planId: plan.id,
    title: plan.title,
  };
};

/**
 * Whether a slot counts as played: ticked off by hand or by a session started
 * from the calendar — or, for a slot of a past or present day, played that
 * day anywhere in the app, going by the stamps the report leaves.
 */
export const isItemDone = (
  item: CalendarItem,
  date: string,
  lastPracticed: LastPracticedMap | null,
) => {
  if (item.done) return true;
  if (!lastPracticed) return false;
  const stamp = item.song
    ? lastPracticed.song[item.song.id]
    : item.exerciseId
      ? lastPracticed.exercise[item.exerciseId]
      : undefined;
  return typeof stamp === "number" && toDateKey(new Date(stamp)) === date;
};

/**
 * How a song is practised when nobody picked: an attached tab was attached on
 * purpose, so it wins (as in routines); without one only the section map can
 * be played.
 */
export const defaultSongMode = (hasGpFile: boolean): SongPracticeMode =>
  hasGpFile ? "gp" : "sections";

const textSlot = (item: CalendarItem, area: PracticeArea): Exercise => ({
  id: `${CALENDAR_EXERCISE_PREFIX}${item.id}`,
  title: item.title ?? "",
  description: item.note ?? "",
  difficulty: "medium",
  category: area === "songs" ? "technique" : area,
  timeInMinutes: item.minutes,
  instructions: item.note ? [item.note] : [],
  tips: [],
  metronomeSpeed: null,
  relatedSkills: [],
});

/**
 * Turns a day's slots into one practice session, in their order and at their
 * lengths. A goal slot opens with the metronome at the goal's milestone; a
 * plan slot brings in its routine's items as they are; a slot that no longer
 * resolves (an exercise gone from the catalog, a deleted routine) is left out.
 * Song slots saved before the tab / section map choice get the default mode,
 * going by the songs the player attached a tab to. A routine played on its own
 * is the routine itself, so it counts as a play of that routine.
 */
export const buildDayPlan = (
  date: string,
  items: CalendarItem[],
  catalog: ReadonlyMap<string, Exercise>,
  gpSongIds: ReadonlySet<string> = new Set(),
  plans: ReadonlyMap<string, ExercisePlan> = new Map(),
): ExercisePlan | null => {
  const exercises: Exercise[] = [];
  const used = new Set<string>();

  if (items.length === 1 && items[0].kind === "plan" && items[0].planId) {
    const plan = plans.get(items[0].planId);
    return plan && plan.exercises.length > 0 ? plan : null;
  }

  items.forEach((item) => {
    if (item.kind === "plan") {
      const plan = item.planId ? plans.get(item.planId) : undefined;
      plan?.exercises.forEach((exercise) => {
        if (used.has(exercise.id)) return;
        used.add(exercise.id);
        exercises.push(exercise);
      });
      return;
    }
    let exercise: Exercise | null = null;
    if (item.song && (item.kind === "song" || item.kind === "roadmap")) {
      exercise = songToExercise(
        item.song,
        item.minutes,
        item.songMode ?? defaultSongMode(gpSongIds.has(item.song.id)),
      );
    } else if (item.exerciseId && catalog.has(item.exerciseId)) {
      const base = catalog.get(item.exerciseId)!;
      exercise = {
        ...base,
        timeInMinutes: item.minutes,
        ...(item.kind === "goal" &&
          item.bpm &&
          base.metronomeSpeed && {
            metronomeSpeed: { ...base.metronomeSpeed, recommended: item.bpm },
          }),
      };
    } else if (
      item.kind === "custom" ||
      item.kind === "roadmap" ||
      // A goal on one of the player's own exercises: its name on a plain timer.
      (item.kind === "goal" && item.title)
    ) {
      exercise = textSlot(item, item.area);
    }
    if (!exercise || used.has(exercise.id)) return;
    used.add(exercise.id);
    exercises.push(exercise);
  });

  if (exercises.length === 0) return null;
  return {
    id: `calendar-${date}`,
    title: "Calendar",
    description: "",
    difficulty: "medium",
    category: "mixed",
    exercises,
    userId: "system",
    image: null,
  };
};

/** Where a slot's own page lives — the goal's panel, the roadmap step. */
export const itemHref = (item: CalendarItem) => {
  if (item.kind === "goal" && item.goalId)
    return `/practice/goal/${item.goalId}`;
  if (item.kind === "roadmap" && item.roadmapId)
    return `/ai-coach?roadmapId=${item.roadmapId}${item.stepId ? `&step=${item.stepId}` : ""}`;
  return null;
};
