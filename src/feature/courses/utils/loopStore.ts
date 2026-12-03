import type { AbLoop } from "./abLoop";

/**
 * The A–B loop of each lesson, kept in this browser: a lick is practised over
 * several days, and the loop should still be there the next time. Only full
 * loops (A and B set) are kept.
 */
const STORAGE_KEY = "rq_course_loops_v1";
// Enough for every lesson of a few long courses; the oldest go first.
const MAX_LOOPS = 300;

type StoredLoops = Record<string, { a: number; b: number; at: number }>;

const keyOf = (courseId: string, lessonId: string) => `${courseId}/${lessonId}`;

const read = (): StoredLoops => {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as StoredLoops) : {};
  } catch {
    return {};
  }
};

export const readLessonLoop = (courseId: string, lessonId: string): AbLoop | null => {
  const stored = read()[keyOf(courseId, lessonId)];
  if (!stored || !Number.isFinite(stored.a) || !Number.isFinite(stored.b) || stored.b <= stored.a) return null;
  return { a: stored.a, b: stored.b };
};

export const storeLessonLoop = (courseId: string, lessonId: string, loop: AbLoop | null) => {
  const loops = read();
  const key = keyOf(courseId, lessonId);
  if (loop && loop.b !== null) loops[key] = { a: loop.a, b: loop.b, at: Date.now() };
  else delete loops[key];
  const kept = Object.entries(loops)
    .sort(([, x], [, y]) => y.at - x.at)
    .slice(0, MAX_LOOPS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage blocked: the loop just won't be remembered.
  }
};
