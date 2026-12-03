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
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { LessonStage } from "./player/LessonStage";
import type { PlayerSettings } from "./player/playerSettings";
import { readStoredSettings, storeSettings } from "./player/playerSettings";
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

  const [settings, setSettings] = useState<PlayerSettings>(readStoredSettings);
  const changeSettings = useCallback((patch: Partial<PlayerSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      storeSettings(next);
      return next;
    });
  }, []);
  const [visited, setVisited] = useState<string[]>([lesson.id]);
  // Goes up when a backing track or a tab starts: the video pauses for it.
  const [pauseSignal, setPauseSignal] = useState(0);

  // How the row is shared between the video and the panel beside it.
  const rowRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(readStoredSplit);
  const [isResizing, setIsResizing] = useState(false);
  // Set while the end-of-session dialog is up: what the clock stopped at.
  const [endingWithMs, setEndingWithMs] = useState<number | null>(null);

  const { timeMs, isIdle, isPaused, resolveIdle, markActive, finish, pause, resume } = useCourseSessionTimer({
    category: course.category,
    idleCheck: !lesson.external,
  });

  // A break stops the clock and the video with it; playing the video again ends the break.
  const togglePause = () => {
    if (isPaused) {
      resume();
      return;
    }
    pause();
    setPauseSignal((current) => current + 1);
  };
  const endBreak = useCallback(() => {
    if (isPaused) resume();
  }, [isPaused, resume]);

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

  const lessons = numberedLessons(course);
  const index = lessons.findIndex((item) => item.lesson.id === lesson.id);
  const previous = index > 0 ? lessons[index - 1] : null;
  const next = index !== -1 ? (lessons[index + 1] ?? null) : null;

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
  const coveredLessons = lessons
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
          {/* Leaving goes through the same question as "End session": the time is never left behind unsaid. */}
          <Button variant='ghost' size='icon' onClick={endSession} aria-label={t("player.back")}>
            <ArrowLeft />
          </Button>
          <div className='min-w-0 space-y-1'>
            <p className='truncate text-[13px] tabular-nums text-zinc-400'>
              {course.title} · {t("player.lesson_of", { number, total })}
            </p>
            <h1 className='truncate text-2xl font-bold text-zinc-50'>{lesson.title}</h1>
          </div>
          <div className='flex shrink-0 items-center gap-1.5 self-end'>
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={() => previous && selectLesson(previous.lesson.id)}
              disabled={!previous}
              aria-label={t("player.previous_lesson")}
              title={`${t("player.previous_lesson")} · P`}>
              <ChevronLeft />
            </Button>
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={() => next && selectLesson(next.lesson.id)}
              disabled={!next}
              aria-label={t("player.next_lesson")}
              title={`${t("player.next_lesson")} · N`}>
              <ChevronRight />
            </Button>
          </div>
          <div className='flex-1' />
          {/* The clock is the break key: it stops until pressed again or the video plays. */}
          <Button
            variant='ghost'
            onClick={togglePause}
            aria-pressed={isPaused}
            aria-label={t(isPaused ? "player.resume_session" : "player.pause_session")}
            title={t(isPaused ? "player.resume_session" : "player.pause_session")}
            className={cn(
              "tabular-nums",
              isPaused && "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200",
            )}>
            {isPaused ? <Play fill='currentColor' /> : <Clock />}
            {formatClock(timeMs / 1000)}
          </Button>
          <Button onClick={endSession}>{t("player.end")}</Button>
        </div>

        {/* Side by side on a wide screen, with a bar between them to drag; stacked on a phone
            and in wide mode, where the video takes the whole row. */}
        <div
          ref={rowRef}
          style={{ "--video-share": `${split}%` } as CSSProperties}
          className={cn(
            "flex flex-col gap-6",
            !settings.wide && "lg:flex-row lg:items-start lg:gap-0",
            // While the bar is dragged, the video and an open PDF must not take the pointer.
            isResizing && "select-none [&_iframe]:pointer-events-none [&_video]:pointer-events-none",
          )}>
          <div className={cn("min-w-0", !settings.wide && "lg:w-[var(--video-share)] lg:shrink-0")}>
            <LessonStage
              key={lesson.id}
              course={course}
              lesson={lesson}
              lessonNumber={number}
              settings={settings}
              onSettingsChange={changeSettings}
              autoPlay={hasPicked}
              pauseSignal={pauseSignal}
              onActivity={markActive}
              onPlay={endBreak}
              upNext={
                next ? { number: next.number, title: next.lesson.title, durationSec: next.lesson.durationSec } : null
              }
              onNextLesson={() => next && selectLesson(next.lesson.id)}
              onPreviousLesson={() => previous && selectLesson(previous.lesson.id)}
              onFinish={endSession}
              countsTime={!isIdle && !isPaused && endingWithMs === null}
            />
          </div>
          {!settings.wide && (
            <SplitHandle
              value={split}
              onChange={setSplit}
              containerRef={rowRef}
              label={t("player.resize")}
              onDraggingChange={setIsResizing}
            />
          )}
          <LessonPanel
            key={lesson.id}
            course={course}
            lesson={lesson}
            onSelectLesson={selectLesson}
            onMediaStart={pauseVideoForMedia}
            className={settings.wide ? "lg:h-[560px] lg:min-h-0" : undefined}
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
