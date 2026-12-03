import type { Course, CoursePatch, ProgressPatch } from "feature/courses/types/course.types";
import { cleanCategories } from "feature/courses/utils/courseCategories";

/**
 * YouTube courses, kept in this browser only: the owner chose not to sync them
 * (2026-11-30), so a playlist added on the desktop app is not on the phone.
 * The whole list is one small JSON value; a course is a few KB of titles.
 */
const STORAGE_KEY = "rq_courses_youtube_v1";

const read = (): Course[] => {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as Course[]) : [];
  } catch {
    return [];
  }
};

const write = (courses: Course[]) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(courses));
  } catch {
    // Storage full or blocked: the course still plays, it just won't be remembered.
  }
};

const change = (id: string, update: (course: Course) => Course | null): Course | null => {
  const courses = read();
  const index = courses.findIndex((course) => course.id === id);
  if (index === -1) return null;
  const updated = update(courses[index]);
  if (!updated) return null;
  courses[index] = updated;
  write(courses);
  return updated;
};

export const listYoutubeCourses = (): Course[] => read();

export const getYoutubeCourse = (id: string): Course | null =>
  read().find((course) => course.id === id) ?? null;

/** Adds a playlist. Adding one that is already here refreshes its lessons and keeps the progress. */
export const saveYoutubeCourse = (course: Course): Course => {
  const courses = read();
  const index = courses.findIndex((existing) => existing.id === course.id);
  if (index === -1) {
    write([...courses, course]);
    return course;
  }
  const previous = courses[index];
  const merged: Course = {
    ...previous,
    cover: course.cover,
    modules: course.modules,
  };
  courses[index] = merged;
  write(courses);
  return merged;
};

export const saveYoutubeProgress = (id: string, lessonId: string, patch: ProgressPatch): Course | null =>
  change(id, (course) => {
    if (!course.modules.some((mod) => mod.lessons.some((lesson) => lesson.id === lessonId))) return null;
    const current = course.progress[lessonId] ?? { pos: 0, done: false, at: 0 };
    return {
      ...course,
      progress: {
        ...course.progress,
        [lessonId]: {
          pos: patch.pos ?? current.pos,
          done: patch.done ?? current.done,
          at: Date.now(),
        },
      },
      ...(patch.touch !== false && { lastLessonId: lessonId, lastPlayedAt: Date.now() }),
      practicedMs: course.practicedMs + Math.max(0, patch.addMs ?? 0),
    };
  });

export const updateYoutubeCourse = (id: string, patch: CoursePatch): Course | null =>
  change(id, (course) => {
    const categories = cleanCategories(
      patch.categories ?? (patch.category ? [patch.category] : undefined),
      course.categories ?? [course.category],
    );
    return { ...course, title: patch.title?.trim() || course.title, category: categories[0], categories };
  });

export const removeYoutubeCourse = (id: string) => {
  write(read().filter((course) => course.id !== id));
};
