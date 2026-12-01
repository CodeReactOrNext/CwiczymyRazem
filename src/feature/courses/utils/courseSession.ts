import type { CourseSource } from "feature/courses/types/course.types";

/**
 * What a course session adds to a practice report: the lessons it covered.
 * The server writes it to `users/{uid}/courseSessions/{reportId}`, where only
 * the player reads it; the session itself is titled with the course's name.
 */
export interface CourseSessionPayload {
  title: string;
  source: CourseSource;
  lessons: CourseSessionLesson[];
}

export interface CourseSessionLesson {
  /** Position in the course, from 1. */
  number: number;
  title: string;
  done: boolean;
}

const MAX_TITLE_LENGTH = 120;
const MAX_LESSON_TITLE_LENGTH = 160;
const MAX_LESSONS = 50;
const MAX_LESSON_NUMBER = 9999;

/** A course session's title, in the log and the feed: the course's own name. */
export const courseReportTitle = (course: { title: string }): string => course.title.trim().slice(0, MAX_TITLE_LENGTH);

const cleanText = (value: unknown, max: number): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/** The payload as the server will store it, or `undefined` for anything that isn't one. */
export const sanitizeCourseSession = (value: unknown): CourseSessionPayload | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const { title, source, lessons } = value as Record<string, unknown>;

  const cleanTitle = cleanText(title, MAX_TITLE_LENGTH);
  if (!cleanTitle) return undefined;
  if (source !== "folder" && source !== "youtube") return undefined;

  const cleanLessons = (Array.isArray(lessons) ? lessons : [])
    .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object")
    .map((entry) => ({
      number: entry.number,
      title: cleanText(entry.title, MAX_LESSON_TITLE_LENGTH),
      done: entry.done === true,
    }))
    .filter(
      (lesson): lesson is CourseSessionLesson =>
        typeof lesson.number === "number" &&
        Number.isInteger(lesson.number) &&
        lesson.number >= 1 &&
        lesson.number <= MAX_LESSON_NUMBER &&
        lesson.title.length > 0,
    )
    .slice(0, MAX_LESSONS);

  return { title: cleanTitle, source, lessons: cleanLessons };
};
