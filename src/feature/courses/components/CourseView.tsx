import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { Breadcrumbs } from "components/Breadcrumbs/Breadcrumbs";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT, PageShell } from "components/PageShell/PageShell";
import { pageTitleClass } from "components/PageTitle/PageTitle";
import { useTranslation } from "hooks/useTranslation";
import { ChevronRight, FolderOpen, MoreHorizontal, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import { convertMsToHM } from "utils/converter";

import { useCourse, useCourseCache } from "../hooks/useCourses";
import { useLessonDone } from "../hooks/useLessonDone";
import { refreshCourse, removeCourse } from "../services/courseRepository";
import { getCoursesApi } from "../services/coursesBridge";
import type { Course, CourseModule } from "../types/course.types";
import {
  courseFraction,
  courseTimeLeft,
  doneCount,
  formatClock,
  isLessonDone,
  lessonCount,
  lessonFraction,
  numberedLessons,
  resumeLesson,
} from "../utils/courseProgress";
import { SHELF_COURSES_HREF, watchHref } from "../utils/courseRoutes";
import { CourseCover } from "./CourseCover";
import { CourseProgressBar } from "./CourseProgressBar";
import { EditCourseDialog } from "./EditCourseDialog";
import { LessonStatusToggle } from "./LessonStatus";

interface LessonListProps {
  course: Course;
  /** The lesson "Resume" leads to; its module starts open. */
  resumeId: string | null;
}

/** Every lesson of the course under its module. Modules fold; a course with one unnamed module is a plain list. */
const LessonList = ({ course, resumeId }: LessonListProps) => {
  const { t } = useTranslation("courses");
  const setLessonDone = useLessonDone(course);
  const numbers = new Map(numberedLessons(course).map((entry) => [entry.lesson.id, entry.number]));
  const [open, setOpen] = useState<Set<string>>(() => {
    const current = course.modules.find((mod) => mod.lessons.some((lesson) => lesson.id === resumeId));
    return new Set([(current ?? course.modules[0])?.id].filter(Boolean) as string[]);
  });
  const toggle = (moduleId: string) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(moduleId)) next.add(moduleId);
      return next;
    });

  const rows = (mod: CourseModule) => (
    <ul>
      {mod.lessons.map((lesson) => {
        const isNew = course.newLessonIds.includes(lesson.id);
        const number = numbers.get(lesson.id) ?? 0;
        const row = (
          <>
            <span className='w-6 shrink-0 text-right text-[13px] tabular-nums text-zinc-500'>
              {number}
            </span>
            <span className='min-w-0 flex-1 truncate text-sm text-zinc-100'>{lesson.title}</span>
            {isNew && (
              <span className='shrink-0 rounded bg-cyan-500/10 px-1.5 py-0.5 text-xs font-medium text-cyan-400'>
                {t("course.new")}
              </span>
            )}
            {lesson.durationSec !== null && (
              <span className='shrink-0 text-[13px] tabular-nums text-zinc-400'>
                {formatClock(lesson.durationSec)}
              </span>
            )}
          </>
        );
        return (
          <li
            key={lesson.id}
            className={cn("flex items-center gap-1 rounded-lg", lesson.id === resumeId && "bg-zinc-800/50")}>
            {/* Its own key: a lesson watched before the course was on the shelf gets ticked off here. */}
            <LessonStatusToggle
              number={number}
              done={isLessonDone(course, lesson.id)}
              fraction={lessonFraction(course, lesson)}
              onToggle={(done) => void setLessonDone(lesson.id, done)}
            />
            {course.available ? (
              <Link
                href={watchHref(course.id, lesson.id)}
                className='flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg pr-3 transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
                {row}
              </Link>
            ) : (
              <div className='flex min-h-11 min-w-0 flex-1 items-center gap-3 pr-3 opacity-50'>{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );

  if (course.modules.length === 1 && !course.modules[0].title) {
    return <div className='rounded-lg bg-zinc-900 p-3'>{rows(course.modules[0])}</div>;
  }

  return (
    <div className='space-y-1 rounded-lg bg-zinc-900 p-3'>
      {course.modules.map((mod) => {
        const isOpen = open.has(mod.id);
        const finished = mod.lessons.filter((lesson) => isLessonDone(course, lesson.id)).length;
        return (
          <div key={mod.id}>
            <button
              type='button'
              onClick={() => toggle(mod.id)}
              aria-expanded={isOpen}
              className='flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-base font-semibold text-zinc-100 transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
              <ChevronRight
                className={cn("h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-fast", isOpen && "rotate-90")}
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 truncate'>{mod.title || t("preview.unnamed_module")}</span>
              <span className='shrink-0 text-[13px] font-normal tabular-nums text-zinc-400'>
                {finished} / {mod.lessons.length}
              </span>
            </button>
            {isOpen && <div className='pb-2'>{rows(mod)}</div>}
          </div>
        );
      })}
    </div>
  );
};

interface CourseViewProps {
  courseId: string;
}

/** One course: how far along it is, the key back into it, and its lessons. */
export const CourseView = ({ courseId }: CourseViewProps) => {
  const { t } = useTranslation("courses");
  const router = useRouter();
  // Opening the page re-reads the folder, so lessons added since show up here.
  const { data: course, isLoading } = useCourse(courseId, { refresh: true });
  const { store, invalidateList } = useCourseCache();
  const [isRemoving, setIsRemoving] = useState(false);
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  if (isLoading) {
    return (
      <PageShell>
        <div className={cn("space-y-8", PAGE_CONTENT)}>
          <Skeleton className='h-40 rounded-lg' />
          <Skeleton className='h-80 rounded-lg' />
        </div>
      </PageShell>
    );
  }

  if (!course) {
    return (
      <PageShell>
        <div className={PAGE_CONTENT}>
          <EmptyState
            title={t("course.missing_title")}
            description={t("course.missing_body")}
            action={
              <Button asChild>
                <Link href={SHELF_COURSES_HREF}>{t("course.back_to_shelf")}</Link>
              </Button>
            }
          />
        </div>
      </PageShell>
    );
  }

  const total = lessonCount(course);
  const done = doneCount(course);
  const resume = resumeLesson(course);
  const started = course.lastLessonId !== null;
  const allDone = total > 0 && done === total;
  const secondsLeft = allDone ? null : courseTimeLeft(course);
  const resumeIsNext = started && resume !== null && resume.lesson.id !== course.lastLessonId;
  const resumeLabel = !resume
    ? null
    : allDone
      ? t("course.again")
      : !started
        ? t("course.start")
        : resumeIsNext
          ? t("course.next")
          : t("course.resume", { number: resume.number });

  const rescan = async () => {
    store(await refreshCourse(course.id));
    toast.success(t("course.rescanned"));
  };

  const remove = async () => {
    setIsRemoving(true);
    await removeCourse(course.id);
    await invalidateList();
    toast.success(t("course.removed"));
    void router.push(SHELF_COURSES_HREF);
  };

  return (
    <PageShell>
      <div className={cn("space-y-8 pt-8", PAGE_CONTENT)}>
        <Breadcrumbs
          items={[{ label: t("shelf.title"), href: SHELF_COURSES_HREF }, { label: course.title }]}
        />

        <div className='grid items-center gap-6 sm:grid-cols-[260px_1fr] sm:gap-8'>
          <CourseCover course={course} className={cn(!course.available && "opacity-40 grayscale")} />
          <div className='min-w-0 space-y-5'>
            <h1 className={pageTitleClass}>{course.title}</h1>
            <div className='space-y-3'>
              <CourseProgressBar value={courseFraction(course)} label={course.title} className='max-w-md' />
              <p className='text-sm tabular-nums text-zinc-400'>
                {t("course.progress", { done, total })}
                {secondsLeft !== null &&
                  secondsLeft >= 60 &&
                  ` · ${t("course.time_left", { time: convertMsToHM(secondsLeft * 1000) })}`}
                {course.practicedMs >= 60000 &&
                  ` · ${t("course.practiced", { time: convertMsToHM(course.practicedMs) })}`}
              </p>
            </div>

            {!course.available && (
              <div className='space-y-1'>
                <p className='text-sm font-semibold text-zinc-200'>{t("course.offline_title")}</p>
                <p className='text-sm text-zinc-400'>{t("course.offline_body")}</p>
              </div>
            )}

            <div className='flex flex-wrap items-center gap-2'>
              {course.available && resume && resumeLabel && (
                <Button asChild size='lg'>
                  <Link href={watchHref(course.id, resume.lesson.id)}>
                    <Play fill='currentColor' />
                    {resumeLabel}
                  </Link>
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant='ghost' size='icon' aria-label={t("course.more")}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start' className='min-w-56'>
                  <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                    <Pencil className='text-zinc-400' />
                    {t("course.edit")}
                  </DropdownMenuItem>
                  {course.source === "folder" && course.available && (
                    <>
                      <DropdownMenuItem onSelect={() => void rescan()}>
                        <RefreshCw className='text-zinc-400' />
                        {t("course.rescan")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void getCoursesApi()?.showFolder(course.id)}>
                        <FolderOpen className='text-zinc-400' />
                        {t("course.show_folder")}
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuItem onSelect={() => setIsConfirmingRemove(true)}>
                    <Trash2 className='text-zinc-400' />
                    {t("course.remove")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>

        <LessonList key={course.id} course={course} resumeId={resume?.lesson.id ?? null} />
      </div>

      {isEditing && <EditCourseDialog course={course} onClose={() => setIsEditing(false)} />}

      <ConfirmDialog
        open={isConfirmingRemove}
        onOpenChange={setIsConfirmingRemove}
        title={t("course.remove_title")}
        description={t(`course.remove_body_${course.source}`)}
        confirmLabel={t("course.remove")}
        cancelLabel={t("course.remove_cancel")}
        onConfirm={remove}
        destructive
        loading={isRemoving}
      />
    </PageShell>
  );
};
