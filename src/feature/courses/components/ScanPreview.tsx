import { Button } from "assets/components/ui/button";
import { Input } from "assets/components/ui/input";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Check, ChevronRight, CircleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { SkillsType } from "types/skillsTypes";

import { getCoursesApi } from "../services/coursesBridge";
import type { Course, CourseScan } from "../types/course.types";
import { CategoryPicker } from "./CategoryPicker";

type ScannedCourse = CourseScan["courses"][number];

const lessonTotal = (course: ScannedCourse) =>
  course.modules.reduce((sum, mod) => sum + mod.lessons.length, 0);

/** The modules and lessons a scan made of one folder, modules folding open. */
const ModuleTree = ({ course }: { course: ScannedCourse }) => {
  const { t } = useTranslation("courses");
  // The first module is open so the player sees how the lessons came out.
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const toggle = (index: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  // Lessons are numbered across the course, so each module starts where the
  // one before it stopped.
  const firstNumbers = course.modules.map(
    (_, index) =>
      course.modules.slice(0, index).reduce((sum, earlier) => sum + earlier.lessons.length, 0) + 1,
  );

  return (
    <div className='space-y-0.5 rounded-lg bg-zinc-950/60 p-2'>
      {course.modules.map((mod, index) => {
        const isOpen = open.has(index);
        const first = firstNumbers[index];
        return (
          <div key={index}>
            <button
              type='button'
              onClick={() => toggle(index)}
              aria-expanded={isOpen}
              className='flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-zinc-100 transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
              <ChevronRight
                className={cn("h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-fast", isOpen && "rotate-90")}
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 truncate'>{mod.title || t("preview.unnamed_module")}</span>
              <span className='shrink-0 text-[13px] font-normal tabular-nums text-zinc-400'>
                {t("count.lessons", { count: mod.lessons.length })}
              </span>
            </button>
            {isOpen && (
              <ul className='pb-2'>
                {mod.lessons.map((lesson, lessonIndex) => (
                  <li key={lessonIndex} className='flex items-baseline gap-3 px-3 py-1.5 text-sm'>
                    <span className='w-6 shrink-0 text-right text-[13px] tabular-nums text-zinc-500'>
                      {first + lessonIndex}
                    </span>
                    <span className='min-w-0 flex-1 truncate text-zinc-200'>{lesson.title}</span>
                    {lesson.files > 0 && (
                      <span className='shrink-0 text-[13px] tabular-nums text-zinc-500'>
                        {t("count.files", { count: lesson.files })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
};

interface ScanPreviewProps {
  scan: CourseScan;
  onBack: () => void;
  onAdded: (courses: Course[]) => void;
}

/**
 * What a folder scan found, before anything is saved: one course to name, or
 * several to pick from. Files that were left out or play elsewhere sit under
 * one quiet line.
 */
export const ScanPreview = ({ scan, onBack, onAdded }: ScanPreviewProps) => {
  const { t } = useTranslation("courses");
  const single = scan.courses.length === 1 ? scan.courses[0] : null;

  const [title, setTitle] = useState(single?.title ?? "");
  const [included, setIncluded] = useState<boolean[]>(() => scan.courses.map(() => true));
  const [categories, setCategories] = useState<SkillsType[]>(["technique"]);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  const externalCount = scan.courses
    .flatMap((course) => course.modules)
    .flatMap((mod) => mod.lessons)
    .filter((lesson) => lesson.external).length;
  const issueCount = scan.skipped.length + externalCount;

  const add = async () => {
    const api = getCoursesApi();
    if (!api) return;
    setIsAdding(true);
    try {
      const choices = scan.courses
        .map((_, index) => ({ index, category: categories[0], categories, ...(single && { title }) }))
        .filter((choice) => included[choice.index]);
      onAdded(await api.addScanned(scan.scanId, choices));
    } catch {
      toast.error(t("add.add_failed"));
      setIsAdding(false);
    }
  };

  return (
    <div className='grid gap-6 md:grid-cols-[minmax(0,1fr)_260px]'>
      <div className='min-w-0 space-y-4'>
        {single ? (
          <>
            <p className='text-[13px] tabular-nums text-zinc-400'>
              {t("count.modules", { count: single.modules.length })} ·{" "}
              {t("count.lessons", { count: lessonTotal(single) })}
            </p>
            <ModuleTree course={single} />
          </>
        ) : (
          <>
            <p className='text-[13px] text-zinc-400'>
              {t("preview.found_courses", { count: scan.courses.length })}
            </p>
            <ul className='space-y-1 rounded-lg bg-zinc-950/60 p-2'>
              {scan.courses.map((course, index) => (
                <li key={index}>
                  <button
                    type='button'
                    aria-pressed={included[index]}
                    aria-label={t("preview.include", { title: course.title })}
                    onClick={() =>
                      setIncluded((current) => current.map((value, i) => (i === index ? !value : value)))
                    }
                    className='flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded",
                        included[index] ? "bg-emerald-500 text-zinc-950" : "bg-zinc-800",
                      )}>
                      {included[index] && <Check className='h-3.5 w-3.5' strokeWidth={3} aria-hidden='true' />}
                    </span>
                    <span className='min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100'>
                      {course.title}
                    </span>
                    <span className='shrink-0 text-[13px] tabular-nums text-zinc-400'>
                      {t("count.lessons", { count: lessonTotal(course) })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {issueCount > 0 && (
          <div className='space-y-2'>
            <button
              type='button'
              onClick={() => setIssuesOpen((value) => !value)}
              aria-expanded={issuesOpen}
              className='flex items-center gap-2 rounded text-[13px] text-zinc-400 transition-colors hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
              <CircleAlert className='h-4 w-4 text-zinc-500' aria-hidden='true' />
              {t("preview.issues", { count: issueCount })}
              <ChevronRight
                className={cn("h-3.5 w-3.5 transition-transform duration-fast", issuesOpen && "rotate-90")}
                aria-hidden='true'
              />
            </button>
            {issuesOpen && (
              <ul className='space-y-1.5 text-[13px] leading-relaxed text-zinc-300'>
                {scan.skipped.map((name) => (
                  <li key={name}>{t("preview.issue_partial", { name })}</li>
                ))}
                {externalCount > 0 && <li>{t("preview.issue_external", { count: externalCount })}</li>}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className='flex flex-col gap-5'>
        {single && (
          <div className='space-y-2'>
            <label htmlFor='course-name' className='text-sm font-medium text-zinc-200'>
              {t("preview.name")}
            </label>
            <Input
              id='course-name'
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
        )}
        <CategoryPicker value={categories} onChange={setCategories} />
        <div className='mt-auto space-y-3 pt-2'>
          <div className='flex gap-2'>
            <Button variant='ghost' onClick={onBack} disabled={isAdding}>
              {t("preview.back")}
            </Button>
            <Button
              className='flex-1'
              onClick={add}
              loading={isAdding}
              disabled={!included.some(Boolean)}>
              {t("add.add_to_shelf")}
            </Button>
          </div>
          <p className='text-[13px] text-zinc-400'>{t("preview.files_stay")}</p>
        </div>
      </div>
    </div>
  );
};
