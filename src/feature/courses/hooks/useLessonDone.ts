import { useTranslation } from "hooks/useTranslation";
import { useCallback } from "react";
import { toast } from "sonner";

import { saveLessonProgress } from "../services/courseRepository";
import type { Course } from "../types/course.types";
import { earlierOpenLessons, findLesson } from "../utils/courseProgress";
import { useCourseCache } from "./useCourses";

/**
 * Ticks a lesson off by hand, or back on, from a list: for lessons the player
 * watched somewhere else before the course was on the shelf. It doesn't count
 * as playing the lesson, so "Resume" stays where it was. Ticking one off with
 * unfinished lessons before it offers to tick those off too.
 */
export const useLessonDone = (course: Course) => {
  const { t } = useTranslation("courses");
  const { store } = useCourseCache();
  const courseId = course.id;

  return useCallback(
    async (lessonId: string, done: boolean) => {
      const updated = await saveLessonProgress(courseId, lessonId, { done, touch: false });
      store(updated);
      if (!done || !updated) return;

      const number = findLesson(updated, lessonId)?.number ?? 0;
      const earlier = earlierOpenLessons(updated, lessonId);
      if (earlier.length === 0) {
        toast.success(t("player.lesson_done", { number }));
        return;
      }
      toast.success(t("player.lesson_done", { number }), {
        action: {
          label: t("list.mark_earlier", { count: earlier.length }),
          onClick: async () => {
            let last = updated;
            for (const entry of earlier) {
              last = (await saveLessonProgress(courseId, entry.lesson.id, { done: true, touch: false })) ?? last;
            }
            store(last);
          },
        },
      });
    },
    [courseId, store, t],
  );
};
