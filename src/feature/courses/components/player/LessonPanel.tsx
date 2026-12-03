import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, AudioLines, ChevronRight, ExternalLink, FileMusic, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useLessonDone } from "../../hooks/useLessonDone";
import { courseMediaUrl, getCoursesApi, readCourseFile } from "../../services/coursesBridge";
import type { AttachmentKind, Course, CourseAttachment, CourseLesson } from "../../types/course.types";
import { formatClock, isLessonDone, lessonFraction, numberedLessons } from "../../utils/courseProgress";
import { LessonStatusToggle } from "../LessonStatus";
import { BackingTrackBar } from "./BackingTrackBar";
import { CourseTabStrip } from "./CourseTabStrip";

const KIND_ICON: Record<AttachmentKind, typeof FileText> = {
  pdf: FileText,
  tab: FileMusic,
  audio: AudioLines,
};

type PanelTab = "lessons" | "files";

interface PdfPaneProps {
  courseId: string;
  pdf: CourseAttachment;
  onBack: () => void;
}

/** A lesson's sheet, in Chromium's own PDF viewer, beside the video. */
const PdfPane = ({ courseId, pdf, onBack }: PdfPaneProps) => {
  const { t } = useTranslation("courses");
  const [url, setUrl] = useState<string | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    void readCourseFile(courseId, pdf.id, "application/pdf").then((file) => {
      if (cancelled) return;
      if (!file) {
        setHasFailed(true);
        return;
      }
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [courseId, pdf.id]);

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      <div className='flex items-center gap-2'>
        <Button variant='ghost' size='icon-sm' onClick={onBack} aria-label={t("files.back")}>
          <ArrowLeft />
        </Button>
        <p className='min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100'>{pdf.title}</p>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={() => void getCoursesApi()?.openFile(courseId, pdf.id)}
          aria-label={t("files.open_system")}
          title={t("files.open_system")}>
          <ExternalLink />
        </Button>
      </div>
      {hasFailed ? (
        <p role='alert' className='px-1 py-6 text-sm text-zinc-400'>
          {t("files.open_failed")}
        </p>
      ) : url ? (
        <iframe src={url} title={pdf.title} className='min-h-[480px] w-full flex-1 rounded-lg bg-zinc-100' />
      ) : (
        <Skeleton className='min-h-[480px] flex-1 rounded-lg' />
      )}
    </div>
  );
};

interface LessonPanelProps {
  course: Course;
  lesson: CourseLesson;
  onSelectLesson: (lessonId: string) => void;
  /** A backing track or a tab started to sound: the video should give way. */
  onMediaStart: () => void;
  className?: string;
}

/**
 * The panel beside the video: the course's lessons, and this lesson's files.
 * Files open right here, at the panel's full width, so a sheet or a tab sits
 * next to the video; the bar between the two sets how much room each gets. A
 * backing track keeps playing above whatever else the panel shows.
 */
export const LessonPanel = ({ course, lesson, onSelectLesson, onMediaStart, className }: LessonPanelProps) => {
  const { t } = useTranslation("courses");
  const [tab, setTab] = useState<PanelTab>("lessons");
  // The sheet or tab on show, and the backing track playing above it.
  const [viewed, setViewed] = useState<CourseAttachment | null>(null);
  const [audio, setAudio] = useState<CourseAttachment | null>(null);
  const setLessonDone = useLessonDone(course);

  const lessons = numberedLessons(course);
  const currentModule = course.modules.find((mod) => mod.lessons.some((item) => item.id === lesson.id));
  const materials = [...(currentModule?.materials ?? []), ...course.materials];
  const hasFiles = lesson.attachments.length > 0 || materials.length > 0;
  const shownTab: PanelTab = hasFiles ? tab : "lessons";

  // The list can be long: the lesson on screen comes into view on its own.
  const currentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [lesson.id]);

  const open = (file: CourseAttachment) => {
    if (file.kind === "audio") setAudio(file);
    else setViewed(file);
  };

  const whenPlaying = (isPlaying: boolean) => {
    if (isPlaying) onMediaStart();
  };

  const fileRows = (files: CourseAttachment[]) => (
    <ul>
      {files.map((file) => {
        const Icon = KIND_ICON[file.kind];
        const isOpen = file.id === audio?.id;
        return (
          <li key={file.id}>
            {/* The whole row opens the file; the one that is playing reads as on. */}
            <button
              type='button'
              onClick={() => open(file)}
              aria-pressed={isOpen}
              className={cn(
                "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left transition-background focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                isOpen ? "bg-emerald-500/15 hover:bg-emerald-500/20" : "hover:bg-zinc-800/60",
              )}>
              <Icon
                className={cn("h-4 w-4 shrink-0", isOpen ? "text-emerald-300" : "text-zinc-400")}
                aria-hidden='true'
              />
              <span className={cn("min-w-0 flex-1 truncate text-sm", isOpen ? "text-emerald-200" : "text-zinc-100")}>
                {file.title}
              </span>
              <ChevronRight className='h-4 w-4 shrink-0 text-zinc-500' aria-hidden='true' />
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <aside
      aria-label={t("player.panel")}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col gap-4 rounded-lg bg-zinc-900 p-4 lg:h-[calc(100dvh-11rem)] lg:min-h-[520px]",
        className,
      )}>
      {hasFiles && (
        <SegmentedControl<PanelTab>
          label={t("player.panel")}
          options={[
            { value: "lessons", label: t("player.tab_lessons") },
            { value: "files", label: t("player.tab_files"), count: lesson.attachments.length || undefined },
          ]}
          selected={[shownTab]}
          onSelect={setTab}
        />
      )}

      {audio && (
        <BackingTrackBar
          key={audio.id}
          src={courseMediaUrl(course.id, audio.id)}
          title={audio.title}
          onClose={() => setAudio(null)}
          onPlayingChange={whenPlaying}
        />
      )}

      {shownTab === "lessons" ? (
        <ol className='min-h-0 flex-1 overflow-y-auto'>
          {lessons.map(({ lesson: item, number, moduleTitle }, index) => {
            const isCurrent = item.id === lesson.id;
            // A course in several modules gets their names as quiet headings.
            const startsModule =
              course.modules.length > 1 && moduleTitle !== (lessons[index - 1]?.moduleTitle ?? null);
            return (
              <li key={item.id}>
                {startsModule && moduleTitle && (
                  <p className={cn("px-3 pb-1.5 text-xs font-semibold text-zinc-400", index > 0 && "pt-6")}>
                    {moduleTitle}
                  </p>
                )}
                <div className={cn("flex items-center gap-1 rounded-lg", isCurrent && "bg-zinc-800/70")}>
                <LessonStatusToggle
                  number={number}
                  done={isLessonDone(course, item.id)}
                  fraction={lessonFraction(course, item)}
                  onToggle={(done) => void setLessonDone(item.id, done)}
                />
                <button
                  type='button'
                  onClick={() => onSelectLesson(item.id)}
                  aria-current={isCurrent ? "true" : undefined}
                  ref={isCurrent ? currentRef : undefined}
                  className='flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg pr-3 text-left transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
                  <span className='w-6 shrink-0 text-right text-[13px] tabular-nums text-zinc-500'>{number}</span>
                  <span className='min-w-0 flex-1 truncate text-sm text-zinc-100'>{item.title}</span>
                  {item.durationSec !== null && (
                    <span className='shrink-0 text-[13px] tabular-nums text-zinc-400'>
                      {formatClock(item.durationSec)}
                    </span>
                  )}
                </button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : viewed?.kind === "pdf" ? (
        <PdfPane key={viewed.id} courseId={course.id} pdf={viewed} onBack={() => setViewed(null)} />
      ) : viewed ? (
        <div className='min-h-0 flex-1 overflow-y-auto'>
          <CourseTabStrip
            key={viewed.id}
            courseId={course.id}
            tab={viewed}
            onClose={() => setViewed(null)}
            onPlayingChange={whenPlaying}
          />
        </div>
      ) : (
        <div className='min-h-0 flex-1 space-y-6 overflow-y-auto'>
          {lesson.attachments.length > 0 ? (
            fileRows(lesson.attachments)
          ) : (
            <p className='px-3 py-2 text-sm text-zinc-400'>{t("files.empty")}</p>
          )}
          {materials.length > 0 && (
            <div className='space-y-1.5'>
              <h3 className='px-3 text-xs font-semibold text-zinc-400'>{t("files.course_materials")}</h3>
              {fileRows(materials)}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
