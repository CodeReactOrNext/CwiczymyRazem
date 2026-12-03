import type { Course, CoursePatch, ProgressPatch } from "feature/courses/types/course.types";

import { getCoursesApi } from "./coursesBridge";
import {
  getYoutubeCourse,
  listYoutubeCourses,
  removeYoutubeCourse,
  saveYoutubeProgress,
  updateYoutubeCourse,
} from "./youtubeCourses";

/**
 * One door to both kinds of course. Folder courses (`cf_…`) live in the
 * desktop app; YouTube courses (`cy_…`) live in this browser. Neither is in
 * Firestore, so nothing here needs the player's uid.
 */
const isFolderCourseId = (id: string) => id.startsWith("cf_");

const lastTouched = (course: Course) => course.lastPlayedAt ?? course.addedAt;

/** Every course on this device, the one played most recently first. */
export const listCourses = async (): Promise<Course[]> => {
  const folderCourses = (await getCoursesApi()?.list()) ?? [];
  return [...folderCourses, ...listYoutubeCourses()].sort((a, b) => lastTouched(b) - lastTouched(a));
};

export const getCourse = async (id: string): Promise<Course | null> => {
  if (!isFolderCourseId(id)) return getYoutubeCourse(id);
  return (await getCoursesApi()?.get(id)) ?? null;
};

/** Re-reads a folder course from disk, picking up new lessons. YouTube courses come back as they are. */
export const refreshCourse = async (id: string): Promise<Course | null> => {
  if (!isFolderCourseId(id)) return getYoutubeCourse(id);
  return (await getCoursesApi()?.rescan(id)) ?? null;
};

export const saveLessonProgress = async (
  id: string,
  lessonId: string,
  patch: ProgressPatch,
): Promise<Course | null> => {
  if (!isFolderCourseId(id)) return saveYoutubeProgress(id, lessonId, patch);
  return (await getCoursesApi()?.saveProgress(id, lessonId, patch)) ?? null;
};

/** Remembers a folder lesson's length. YouTube already told us. */
export const saveLessonDuration = async (id: string, lessonId: string, seconds: number) => {
  if (isFolderCourseId(id)) await getCoursesApi()?.setDuration(id, lessonId, seconds);
};

export const updateCourse = async (id: string, patch: CoursePatch): Promise<Course | null> => {
  if (!isFolderCourseId(id)) return updateYoutubeCourse(id, patch);
  // `category` too: a desktop build from before `categories` reads only that.
  const withMain = patch.categories?.length ? { ...patch, category: patch.categories[0] } : patch;
  return (await getCoursesApi()?.update(id, withMain)) ?? null;
};

/** Takes the course off the shelf. A folder course's files are left alone. */
export const removeCourse = async (id: string) => {
  if (!isFolderCourseId(id)) removeYoutubeCourse(id);
  else await getCoursesApi()?.remove(id);
};
