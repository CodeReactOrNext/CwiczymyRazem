import type { Course, CourseLesson } from "feature/courses/types/course.types";

/** A lesson counts as watched once this much of it has played. */
export const DONE_AT_FRACTION = 0.9;

export interface NumberedLesson {
  lesson: CourseLesson;
  /** Position in the whole course, from 1. */
  number: number;
  moduleTitle: string;
}

/** Every lesson of the course in order, numbered across modules. */
export const numberedLessons = (course: Course): NumberedLesson[] => {
  let number = 0;
  return course.modules.flatMap((mod) =>
    mod.lessons.map((lesson) => {
      number += 1;
      return { lesson, number, moduleTitle: mod.title };
    }),
  );
};

export const findLesson = (course: Course, lessonId: string | null | undefined): NumberedLesson | null =>
  numberedLessons(course).find((entry) => entry.lesson.id === lessonId) ?? null;

export const isLessonDone = (course: Course, lessonId: string): boolean =>
  course.progress[lessonId]?.done === true;

export const doneCount = (course: Course): number =>
  numberedLessons(course).filter((entry) => isLessonDone(course, entry.lesson.id)).length;

export const lessonCount = (course: Course): number =>
  course.modules.reduce((sum, mod) => sum + mod.lessons.length, 0);

/** 0–1. An empty course counts as not started. */
export const courseFraction = (course: Course): number => {
  const total = lessonCount(course);
  return total === 0 ? 0 : doneCount(course) / total;
};

/** How far into a lesson the player is, 0–1; 0 while its length is unknown. */
export const lessonFraction = (course: Course, lesson: CourseLesson): number => {
  if (isLessonDone(course, lesson.id)) return 1;
  const pos = course.progress[lesson.id]?.pos ?? 0;
  if (!lesson.durationSec || pos <= 0) return 0;
  return Math.min(pos / lesson.durationSec, 1);
};

/** Seconds left in a lesson, or null while its length is unknown. A finished lesson has none left. */
export const lessonTimeLeft = (course: Course, lesson: CourseLesson): number | null => {
  if (lesson.durationSec === null) return null;
  if (isLessonDone(course, lesson.id)) return 0;
  return Math.max(lesson.durationSec - (course.progress[lesson.id]?.pos ?? 0), 0);
};

/**
 * Seconds left in the whole course, or null unless every lesson's length is
 * known (a folder lesson's is only after it was opened once): a guess from
 * half the lessons would be a made-up number.
 */
export const courseTimeLeft = (course: Course): number | null => {
  let total = 0;
  for (const { lesson } of numberedLessons(course)) {
    const left = lessonTimeLeft(course, lesson);
    if (left === null) return null;
    total += left;
  }
  return total;
};

/** The lesson after `lessonId`, or null at the end of the course. */
export const nextLesson = (course: Course, lessonId: string): NumberedLesson | null => {
  const lessons = numberedLessons(course);
  const index = lessons.findIndex((entry) => entry.lesson.id === lessonId);
  return index === -1 ? null : (lessons[index + 1] ?? null);
};

/**
 * Where "Resume" leads: the lesson last opened if it isn't finished, otherwise
 * the first unfinished one after it, otherwise the first unfinished one at all.
 * Null only for a course with no lessons.
 */
export const resumeLesson = (course: Course): NumberedLesson | null => {
  const lessons = numberedLessons(course);
  if (lessons.length === 0) return null;
  const open = (entry: NumberedLesson) => !isLessonDone(course, entry.lesson.id);

  const lastIndex = lessons.findIndex((entry) => entry.lesson.id === course.lastLessonId);
  if (lastIndex !== -1) {
    if (open(lessons[lastIndex])) return lessons[lastIndex];
    const after = lessons.slice(lastIndex + 1).find(open);
    if (after) return after;
  }
  return lessons.find(open) ?? lessons[lastIndex === -1 ? 0 : lastIndex];
};

/** "1:02:03" or "4:05". */
export const formatClock = (totalSeconds: number): string => {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** The unfinished lessons before `lessonId`, in order. */
export const earlierOpenLessons = (course: Course, lessonId: string): NumberedLesson[] => {
  const lessons = numberedLessons(course);
  const index = lessons.findIndex((entry) => entry.lesson.id === lessonId);
  return lessons.slice(0, Math.max(index, 0)).filter((entry) => !isLessonDone(course, entry.lesson.id));
};

/** "4:05.3": a loop point, to the tenth of a second. */
export const formatClockPrecise = (totalSeconds: number): string => {
  const tenths = Math.max(0, Math.round(totalSeconds * 10));
  return `${formatClock(Math.floor(tenths / 10))}.${tenths % 10}`;
};
