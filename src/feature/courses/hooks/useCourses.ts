import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { getCourse, listCourses, refreshCourse } from "../services/courseRepository";
import type { Course } from "../types/course.types";

const coursesKey = ["courses"] as const;
const courseKey = (id: string | null) => ["courses", id] as const;

/** Every course on this device. Local reads, so it refetches on each visit. */
export const useCourses = () =>
  useQuery({ queryKey: coursesKey, queryFn: listCourses, staleTime: 0 });

/**
 * One course. `refresh` re-reads a folder course from disk first, so lessons
 * added to the folder since the last visit show up.
 */
export const useCourse = (id: string | null, { refresh = false }: { refresh?: boolean } = {}) =>
  useQuery({
    queryKey: courseKey(id),
    queryFn: () => (refresh ? refreshCourse(id!) : getCourse(id!)),
    enabled: !!id,
    staleTime: 0,
    // A refresh re-reads the folder from disk: once per visit is enough.
    refetchOnWindowFocus: false,
  });

/** Puts a course the repository just returned into the cache, and marks the list stale. */
export const useCourseCache = () => {
  const queryClient = useQueryClient();

  const store = useCallback(
    (course: Course | null) => {
      if (course) queryClient.setQueryData(courseKey(course.id), course);
    },
    [queryClient],
  );
  const invalidateList = useCallback(
    () => queryClient.invalidateQueries({ queryKey: coursesKey, exact: true }),
    [queryClient],
  );

  return { store, invalidateList };
};
