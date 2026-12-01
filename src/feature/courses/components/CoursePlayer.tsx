import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT, PageShell } from "components/PageShell/PageShell";
import { setActivity, updateTimerTime } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, Clock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAppDispatch } from "store/hooks";

import { useCourse } from "../hooks/useCourses";
import { useCourseSessionTimer } from "../hooks/useCourseSessionTimer";
import type { Course } from "../types/course.types";
import type { NumberedLesson } from "../utils/courseProgress";
import {
  findLesson,
  formatClock,
  isLessonDone,
  lessonCount,
  numberedLessons,
  resumeLesson,
} from "../utils/courseProgress";
import { courseHref, SHELF_COURSES_HREF, watchHref } from "../utils/courseRoutes";
import { courseReportTitle } from "../utils/courseSession";
import { EndSessionDialog } from "./player/EndSessionDialog";
import { LessonPanel } from "./player/LessonPanel";
import type { PlayerSettings } from "./player/LessonStage";
import { LessonStage } from "./player/LessonStage";
import { readStoredSplit, SplitHandle } from "./player/SplitHandle";

// The report form takes whole minutes: less than one has nothing to log.
const MIN_SESSION_MS = 60 * 1000;

interface PlayerSessionProps {
  course: Course;
  entry: NumberedLesson;
}

/**
 * A course session: the lesson on screen, the panel of lessons and files
 * beside it, the session clock above, and the dialog that logs the time at the
 * end. It stays mounted while the player moves between lessons, so the clock
 * and the list of lessons covered carry across.
 */
const PlayerSession = ({ course, entry: firstEntry }: PlayerSessionProps) => {
  const { t } = useTranslation("courses");
  const router = useRouter();
  const dispatch = useAppDispatch();

  // The lesson on screen is the player's own state: a click in the list swaps
  // it at once, and the address follows so a reload lands on the same lesson.
  const [lessonId, setLessonId] = useState(firstEntry.lesson.id);
  const { lesson, number } = findLesson(course, lessonId) ?? firstEntry;
  const total = lessonCount(course);
  // A lesson picked from the list starts playing; the one the page opened on waits.
  const [hasPicked, setHasPicked] = useState(false);

  const [settings, setSettings] = useState<PlayerSettings>({ rate: 1, mirrored: false, metronome: false });
  const [visited, setVisited] = useState<string[]>([lesson.id]);
  // Goes up when a backing track or a tab starts: the video pauses for it.
  const [pauseSignal, setPauseSignal] = useState(0);

  // How the row is shared between the video and the panel beside it.
  const rowRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(readStoredSplit);
  const [isResizing, setIsResizing] = useState(false);
  // Set while the end-of-session dialog is up: what the clock stopped at.
  const [endingWithMs, setEndingWithMs] = useState<number | null>(null);

  const { timeMs, isIdle, resolveIdle, markActive, finish, resume } = useCourseSessionTimer({
    category: course.category,
    idleCheck: !lesson.external,
  });

  // "Live now" says which course the player is in.
  const publicTitle = courseReportTitle(course);
  useEffect(() => {
    dispatch(
      setActivity({ planTitle: publicTitle, exerciseTitle: lesson.title, timestamp: Date.now() }),
    );
    return () => {
      dispatch(setActivity(null));
    };
  }, [dispatch, publicTitle, lesson.title]);

  const selectLesson = (nextId: string) => {
    if (nextId === lesson.id) return;
    setLessonId(nextId);
    setHasPicked(true);
    setVisited((current) => (current.includes(nextId) ? current : [...current, nextId]));
    void router.replace(watchHref(course.id, nextId), undefined, { shallow: true });
  };

  const pauseVideoForMedia = () => {
    setPauseSignal((current) => current + 1);
    markActive();
  };

  // "End session" stops the clock and asks how to file the time, right here.
  const endSession = () => {
    const totalMs = finish();
    dispatch(updateTimerTime({ type: course.category, time: totalMs }));
    if (totalMs < MIN_SESSION_MS) {
      toast(t("player.too_short"));
      void router.push(courseHref(course.id));
      return;
    }
    setEndingWithMs(totalMs);
  };

  const keepPracticing = () => {
    setEndingWithMs(null);
    resume();
  };

  const covered = new Set([...visited, lesson.id]);
  const coveredLessons = numberedLessons(course)
    .filter((item) => covered.has(item.lesson.id))
    .map((item) => ({
      number: item.number,
      title: item.lesson.title,
      done: isLessonDone(course, item.lesson.id),
    }));

  return (
    <PageShell>
      <div className={cn("space-y-6", PAGE_CONTENT)}>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-3'>
          <Button asChild variant='ghost' size='icon' aria-label={t("player.back")}>
            <Link href={courseHref(course.id)}>
              <ArrowLeft />
            </Link>
          </Button>
          <div className='min-w-0 flex-1 space-y-1'>
            <p className='truncate text-[13px] tabular-nums text-zinc-400'>
              {course.title} · {t("player.lesson_of", { number, total })}
            </p>
            <h1 className='truncate text-2xl font-bold text-zinc-50'>{lesson.title}</h1>
          </div>
          <span
            title={t("player.session_time")}
            className='flex items-center gap-2 text-sm font-medium tabular-nums text-zinc-300'>
            <Clock className='h-4 w-4 text-zinc-500' aria-label={t("player.session_time")} />
            {formatClock(timeMs / 1000)}
          </span>
          <Button onClick={endSession}>{t("player.end")}</Button>
        </div>

        {/* Side by side on a wide screen, with a bar between them to drag; stacked on a phone. */}
        <div
          ref={rowRef}
          style={{ "--video-share": `${split}%` } as CSSProperties}
          className={cn(
            "flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-0",
            // While the bar is dragged, the video and an open PDF must not take the pointer.
            isResizing && "select-none [&_iframe]:pointer-events-none [&_video]:pointer-events-none",
          )}>
          <div className='min-w-0 lg:w-[var(--video-share)] lg:shrink-0'>
            <LessonStage
              key={lesson.id}
              course={course}
              lesson={lesson}
              lessonNumber={number}
              settings={settings}
              onSettingsChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
              autoPlay={hasPicked}
              pauseSignal={pauseSignal}
              onActivity={markActive}
              countsTime={!isIdle && endingWithMs === null}
            />
          </div>
          <SplitHandle
            value={split}
            onChange={setSplit}
            containerRef={rowRef}
            label={t("player.resize")}
            onDraggingChange={setIsResizing}
          />
          <LessonPanel
            key={lesson.id}
            course={course}
            lesson={lesson}
            onSelectLesson={selectLesson}
            onMediaStart={pauseVideoForMedia}
          />
        </div>
      </div>

      {endingWithMs !== null && (
        <EndSessionDialog
          course={course}
          totalMs={endingWithMs}
          lessons={coveredLessons}
          onCancel={keepPracticing}
          onLogged={() => void router.push(courseHref(course.id))}
        />
      )}

      {/* Has to be answered: either way the clock starts again, with or without the idle minutes. */}
      <Dialog open={isIdle}>
        <DialogContent
          hideCloseButton
          className='sm:max-w-md'
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{t("idle.title")}</DialogTitle>
            <DialogDescription>{t("idle.body")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => resolveIdle(false)}>
              {t("idle.no")}
            </Button>
            <Button onClick={() => resolveIdle(true)}>{t("idle.yes")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
};

interface CoursePlayerProps {
  courseId: string;
  /** From the URL; missing or unknown falls back to the lesson "Resume" would open. */
  lessonId: string | null;
}

/** The lesson player. Loads the course, then hands over to the session. */
export const CoursePlayer = ({ courseId, lessonId }: CoursePlayerProps) => {
  const { t } = useTranslation("courses");
  const { data: course, isLoading } = useCourse(courseId);

  if (isLoading) {
    return (
      <PageShell>
        <div className={cn("grid gap-5 lg:grid-cols-[62fr_38fr]", PAGE_CONTENT)}>
          <Skeleton className='aspect-video rounded-lg' />
          <Skeleton className='h-80 rounded-lg' />
        </div>
      </PageShell>
    );
  }

  const entry = course ? (findLesson(course, lessonId) ?? resumeLesson(course)) : null;

  if (!course || !entry || !course.available) {
    const isOffline = !!course && !course.available;
    return (
      <PageShell>
        <div className={PAGE_CONTENT}>
          <EmptyState
            title={t(isOffline ? "course.offline_title" : "course.missing_title")}
            description={t(isOffline ? "course.offline_body" : "course.missing_body")}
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

  return <PlayerSession course={course} entry={entry} />;
};
