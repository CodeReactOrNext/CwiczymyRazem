import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import { useTranslation } from "hooks/useTranslation";
import { Folder, ListVideo, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { useCourses } from "../hooks/useCourses";
import { isFolderCoursesAvailable } from "../services/coursesBridge";
import type { Course } from "../types/course.types";
import { courseFraction, doneCount, lessonCount, lessonFraction, resumeLesson } from "../utils/courseProgress";
import { courseHref, watchHref } from "../utils/courseRoutes";
import { CourseCover } from "./CourseCover";
import { CourseProgressBar } from "./CourseProgressBar";

const noopSubscribe = () => () => {};

const SOURCE_ICON = { folder: Folder, youtube: ListVideo } as const;

/** The course the player was last in, with one key to get back into it. */
const ContinueCard = ({ course }: { course: Course }) => {
  const { t } = useTranslation("courses");
  const resume = resumeLesson(course);
  if (!resume) return null;

  return (
    <div className='grid items-center gap-5 rounded-lg bg-zinc-900 p-5 sm:grid-cols-[200px_1fr_auto] sm:gap-6'>
      <CourseCover course={course} className='hidden sm:block' />
      <div className='min-w-0 space-y-3'>
        <div className='space-y-1'>
          <p className='truncate text-[13px] text-zinc-400'>{course.title}</p>
          <h3 className='line-clamp-2 text-lg font-semibold leading-snug text-zinc-50'>
            <span className='tabular-nums'>{resume.number}</span> · {resume.lesson.title}
          </h3>
        </div>
        <CourseProgressBar
          value={lessonFraction(course, resume.lesson)}
          label={resume.lesson.title}
          className='max-w-sm'
        />
      </div>
      <Button asChild size='lg'>
        <Link href={watchHref(course.id, resume.lesson.id)}>
          <Play fill='currentColor' />
          {t("list.resume")}
        </Link>
      </Button>
    </div>
  );
};

const CourseCard = ({ course }: { course: Course }) => {
  const { t } = useTranslation("courses");
  const SourceIcon = SOURCE_ICON[course.source];

  return (
    <Link
      href={courseHref(course.id)}
      className='flex flex-col gap-3 rounded-lg bg-zinc-900 p-3 pb-4 transition-background hover:bg-zinc-800/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
      <CourseCover course={course} className={cn(!course.available && "opacity-40 grayscale")} />
      <h3 className='line-clamp-2 px-1 pt-1 text-base font-semibold leading-snug text-zinc-100'>
        {course.title}
      </h3>
      <div className='mt-auto space-y-2 px-1'>
        <CourseProgressBar value={courseFraction(course)} label={course.title} thin />
        <div className='flex items-center justify-between gap-3 text-[13px] tabular-nums text-zinc-400'>
          <span className='truncate'>
            {course.available
              ? t("list.progress", { done: doneCount(course), total: lessonCount(course) })
              : t("list.offline")}
          </span>
          <SourceIcon
            className='h-4 w-4 shrink-0 text-zinc-500'
            aria-label={t(`list.source_${course.source}`)}
          />
        </div>
      </div>
    </Link>
  );
};

interface CoursesViewProps {
  onAddCourse: () => void;
}

/** The Courses side of the shelf: the lesson to resume, then every course on this device. */
export const CoursesView = ({ onAddCourse }: CoursesViewProps) => {
  const { t } = useTranslation("courses");
  const { data: courses, isLoading } = useCourses();
  const isDesktop = useSyncExternalStore(noopSubscribe, isFolderCoursesAvailable, () => false);

  if (isLoading || !courses) {
    return (
      <div className={cn("grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4", PAGE_CONTENT)}>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className='aspect-[4/5] rounded-lg' />
        ))}
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className={PAGE_CONTENT}>
        <EmptyState
          title={t("list.empty_title")}
          description={t(isDesktop ? "list.empty_desktop" : "list.empty_web")}
          action={
            <Button onClick={onAddCourse}>
              <Plus />
              {t("shelf.add_course")}
            </Button>
          }
        />
      </div>
    );
  }

  // The list is sorted by last played; the first course that can be opened is
  // the one to pick up again.
  const current = courses.find((course) => course.available && course.lastLessonId);

  return (
    <div className={cn("space-y-10", PAGE_CONTENT)}>
      {current && <ContinueCard course={current} />}
      <div className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
        {courses.map((course) => (
          <CourseCard key={course.id} course={course} />
        ))}
      </div>
    </div>
  );
};
