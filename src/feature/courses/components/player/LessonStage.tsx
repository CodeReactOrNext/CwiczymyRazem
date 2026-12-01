import { Accordion } from "assets/components/ui/accordion";
import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Slider } from "assets/components/ui/slider";
import { cn } from "assets/lib/utils";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import FreeTimerMetronome from "layouts/TimerLayout/components/FreeTimerMetronome";
import { Check, MoreHorizontal, Pause, Play, Repeat, RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useCourseCache } from "../../hooks/useCourses";
import { saveLessonDuration, saveLessonProgress } from "../../services/courseRepository";
import { courseMediaUrl, getCoursesApi } from "../../services/coursesBridge";
import type { Course, CourseLesson } from "../../types/course.types";
import { DONE_AT_FRACTION, formatClock, isLessonDone } from "../../utils/courseProgress";
import { LocalVideoEngine } from "./LocalVideoEngine";
import type { MediaHandle } from "./mediaEngine";
import { PLAYBACK_RATES } from "./mediaEngine";
import { YoutubeEngine } from "./YoutubeEngine";

const SKIP_SEC = 5;
const SAVE_EVERY_MS = 5000;

const ON_KEY = "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200";

/** What the player keeps from one lesson to the next. */
export interface PlayerSettings {
  rate: number;
  mirrored: boolean;
  metronome: boolean;
}

interface LessonStageProps {
  course: Course;
  lesson: CourseLesson;
  lessonNumber: number;
  settings: PlayerSettings;
  onSettingsChange: (patch: Partial<PlayerSettings>) => void;
  /** Starts the video as soon as it has loaded: the player just picked this lesson. */
  autoPlay: boolean;
  /**
   * Goes up each time something beside the video starts to sound (a backing
   * track, a tab): the video gives way to it.
   */
  pauseSignal: number;
  /** Called while anything is playing, so the session knows the player is here. */
  onActivity: () => void;
  /** False while the session clock is stopped (the idle question is up). */
  countsTime: boolean;
}

/**
 * One lesson on screen: the video, its position, and the few controls a
 * guitarist reaches for: back five seconds, slower, loop this bit. Keyed by
 * lesson, so everything here starts fresh when the lesson changes.
 */
export const LessonStage = ({
  course,
  lesson,
  lessonNumber,
  settings,
  onSettingsChange,
  autoPlay,
  pauseSignal,
  onActivity,
  countsTime,
}: LessonStageProps) => {
  const { t } = useTranslation("courses");
  const { store } = useCourseCache();
  const courseId = course.id;
  const lessonId = lesson.id;
  const isDone = isLessonDone(course, lessonId);

  // Where the player stopped last time; a finished lesson starts over.
  const [startAt] = useState(() => (isDone ? 0 : (course.progress[lessonId]?.pos ?? 0)));
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(lesson.durationSec ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasError, setHasError] = useState(false);
  // The loop is set in two presses: its start, then its end.
  const [loop, setLoop] = useState<{ a: number; b: number | null } | null>(null);

  // Which video of the lesson is on screen: its own, or another take of it
  // (the slow one). The saved position belongs to the lesson's own video.
  const variants = lesson.variants ?? [];
  const [source, setSource] = useState({ id: lessonId, startAt, autoPlay });
  const isMain = source.id === lessonId;
  const sourceIsExternal = isMain
    ? lesson.external
    : (variants.find((variant) => variant.id === source.id)?.external ?? false);

  const handleRef = useRef<MediaHandle>(null);
  const timeRef = useRef(startAt);
  const mainPosRef = useRef(startAt);
  const countsTimeRef = useRef(countsTime);
  const autoDoneRef = useRef(isDone);

  useEffect(() => {
    countsTimeRef.current = countsTime;
  }, [countsTime]);

  useEffect(() => {
    if (pauseSignal > 0) handleRef.current?.pause();
  }, [pauseSignal]);

  // The position, and the time spent with the lesson open, saved as it goes.
  useEffect(() => {
    let lastSaveAt = Date.now();
    const save = () => {
      const now = Date.now();
      const addMs = countsTimeRef.current ? now - lastSaveAt : 0;
      lastSaveAt = now;
      void saveLessonProgress(courseId, lessonId, { pos: mainPosRef.current, addMs }).then(store);
    };
    const interval = setInterval(save, SAVE_EVERY_MS);
    window.addEventListener("pagehide", save);
    return () => {
      clearInterval(interval);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [courseId, lessonId, store]);

  const setDone = useCallback(
    (done: boolean) => {
      autoDoneRef.current = done;
      void saveLessonProgress(courseId, lessonId, { done, pos: mainPosRef.current }).then(store);
      if (done) toast.success(t("player.lesson_done", { number: lessonNumber }));
    },
    [courseId, lessonId, lessonNumber, store, t],
  );

  const handleReady = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      setDuration(seconds);
      // The lesson's length is its own video's, not a slowed take's.
      if (isMain && Math.round(seconds) !== lesson.durationSec) {
        void saveLessonDuration(courseId, lessonId, seconds);
      }
    },
    [courseId, lessonId, lesson.durationSec, isMain],
  );

  const handleTime = useCallback(
    (seconds: number) => {
      timeRef.current = seconds;
      if (isMain) mainPosRef.current = seconds;
      setTime(seconds);
      if (loop && loop.b !== null && seconds >= loop.b) handleRef.current?.seek(loop.a);
      if (!autoDoneRef.current && duration > 0 && seconds / duration >= DONE_AT_FRACTION) setDone(true);
    },
    [isMain, loop, duration, setDone],
  );

  /** Puts another take of the lesson on screen. The lesson's own video picks up where it was. */
  const selectSource = (id: string) => {
    if (id === source.id) return;
    const start = id === lessonId ? mainPosRef.current : 0;
    setSource({ id, startAt: start, autoPlay: true });
    timeRef.current = start;
    setTime(start);
    setDuration(id === lessonId ? (lesson.durationSec ?? 0) : 0);
    setLoop(null);
    setIsPlaying(false);
    setHasError(false);
  };

  const handlePlayingChange = useCallback(
    (playing: boolean) => {
      setIsPlaying(playing);
      if (playing) onActivity();
    },
    [onActivity],
  );

  const handleEnded = useCallback(() => setIsPlaying(false), []);
  const handleError = useCallback(() => setHasError(true), []);

  // A video that plays for twenty minutes untouched is still being watched.
  useEffect(() => {
    if (!isPlaying) return undefined;
    const interval = setInterval(onActivity, SAVE_EVERY_MS);
    return () => clearInterval(interval);
  }, [isPlaying, onActivity]);

  const togglePlay = useCallback(() => {
    if (isPlaying) handleRef.current?.pause();
    else handleRef.current?.play();
  }, [isPlaying]);

  const seekTo = useCallback(
    (seconds: number) => {
      const target = Math.min(Math.max(seconds, 0), duration || seconds);
      handleRef.current?.seek(target);
      timeRef.current = target;
      if (isMain) mainPosRef.current = target;
      setTime(target);
    },
    [duration, isMain],
  );

  const skip = useCallback((delta: number) => seekTo(timeRef.current + delta), [seekTo]);

  // Space and the arrows, unless the keys belong to a control that has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select, [role='slider'], [role='menu'], [role='dialog']")) {
        return;
      }
      if (event.key === " " || event.key === "k") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft") {
        skip(-SKIP_SEC);
      } else if (event.key === "ArrowRight") {
        skip(SKIP_SEC);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, skip]);

  const cycleRate = () => {
    const index = PLAYBACK_RATES.indexOf(settings.rate as (typeof PLAYBACK_RATES)[number]);
    onSettingsChange({ rate: PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length] });
  };

  const pressLoop = () => {
    if (!loop) {
      setLoop({ a: timeRef.current, b: null });
      toast(t("player.loop_started"));
    } else if (loop.b === null) {
      if (timeRef.current <= loop.a + 1) toast(t("player.loop_too_early"));
      else setLoop({ a: loop.a, b: timeRef.current });
    } else {
      setLoop(null);
    }
  };

  const loopLabel = !loop
    ? t("player.loop")
    : loop.b === null
      ? t("player.loop_set_end")
      : `${formatClock(loop.a)}–${formatClock(loop.b)}`;

  const engineProps = {
    ref: handleRef,
    startAt: source.startAt,
    autoPlay: source.autoPlay,
    rate: settings.rate,
    mirrored: settings.mirrored,
    onReady: handleReady,
    onTime: handleTime,
    onPlayingChange: handlePlayingChange,
    onEnded: handleEnded,
    onError: handleError,
  };

  const hasVideo = !sourceIsExternal && !hasError;

  const doneKey = (
    <Button
      variant='ghost'
      onClick={() => setDone(!isDone)}
      aria-pressed={isDone}
      className={cn("px-3", isDone && ON_KEY)}>
      <Check />
      {t(isDone ? "player.done" : "player.mark_done")}
    </Button>
  );

  return (
    <div className='space-y-5'>
      <div className='relative aspect-video overflow-hidden rounded-lg bg-black'>
        {sourceIsExternal ? (
          <div className='flex h-full flex-col items-center justify-center gap-4 px-6 text-center'>
            <div className='space-y-1'>
              <p className='text-base font-semibold text-zinc-100'>{t("player.external_title")}</p>
              <p className='text-sm text-zinc-400'>{t("player.external_body")}</p>
            </div>
            <Button onClick={() => void getCoursesApi()?.openFile(courseId, source.id)}>
              {t("player.open_external")}
            </Button>
          </div>
        ) : hasError ? (
          <p role='alert' className='flex h-full items-center justify-center px-6 text-center text-sm text-zinc-400'>
            {t("player.load_error")}
          </p>
        ) : lesson.videoId ? (
          <YoutubeEngine videoId={lesson.videoId} {...engineProps} />
        ) : (
          <LocalVideoEngine key={source.id} src={courseMediaUrl(courseId, source.id)} {...engineProps} />
        )}
      </div>

      {hasVideo && (
        <>
          <div className='flex items-center gap-3'>
            <span className='w-12 shrink-0 text-right text-[13px] tabular-nums text-zinc-400'>
              {formatClock(time)}
            </span>
            <div className='relative flex-1'>
              {loop && duration > 0 && (
                <span
                  aria-hidden='true'
                  className='pointer-events-none absolute top-1/2 h-3.5 -translate-y-1/2 rounded bg-cyan-400/25'
                  style={{
                    left: `${(loop.a / duration) * 100}%`,
                    width: `${(((loop.b ?? time) - loop.a) / duration) * 100}%`,
                  }}
                />
              )}
              <Slider
                aria-label={t("player.seek")}
                value={[time]}
                max={duration || 1}
                step={1}
                onValueChange={([seconds]) => seekTo(seconds)}
              />
            </div>
            <span className='w-12 shrink-0 text-[13px] tabular-nums text-zinc-400'>
              {formatClock(duration)}
            </span>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <Button size='icon' onClick={togglePlay} aria-label={t(isPlaying ? "player.pause" : "player.play")}>
              {isPlaying ? <Pause fill='currentColor' /> : <Play fill='currentColor' />}
            </Button>
            <Button variant='ghost' size='icon' onClick={() => skip(-SKIP_SEC)} aria-label={t("player.back5")}>
              <RotateCcw />
            </Button>
            <Button variant='ghost' size='icon' onClick={() => skip(SKIP_SEC)} aria-label={t("player.forward5")}>
              <RotateCw />
            </Button>
            <Button
              variant='ghost'
              onClick={cycleRate}
              aria-label={`${t("player.speed")} ${settings.rate}×`}
              className={cn("px-3 tabular-nums", settings.rate !== 1 && ON_KEY)}>
              {settings.rate}×
            </Button>
            <Button
              variant='ghost'
              onClick={pressLoop}
              aria-pressed={loop !== null}
              className={cn("px-3 tabular-nums", loop && ON_KEY)}>
              <Repeat />
              {loopLabel}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant='ghost' size='icon' aria-label={t("player.more")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='start' className='min-w-52'>
                <DropdownMenuCheckboxItem
                  checked={settings.mirrored}
                  onCheckedChange={(mirrored) => onSettingsChange({ mirrored })}>
                  {t("player.mirror")}
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={settings.metronome}
                  onCheckedChange={(metronome) => onSettingsChange({ metronome })}>
                  {t("player.metronome")}
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className='ml-auto flex flex-wrap items-center gap-2'>
              {variants.length > 0 && (
                <SegmentedControl
                  label={t("player.takes")}
                  options={[
                    { value: lessonId, label: t("player.take_main") },
                    ...variants.map((variant) => ({ value: variant.id, label: variant.title })),
                  ]}
                  selected={[source.id]}
                  onSelect={selectSource}
                />
              )}
              {doneKey}
            </div>
          </div>
        </>
      )}

      {/* A lesson that plays elsewhere still gets ticked off here. */}
      {!hasVideo && <div className='flex'>{doneKey}</div>}

      {settings.metronome && (
        <Accordion type='multiple'>
          <FreeTimerMetronome />
        </Accordion>
      )}
    </div>
  );
};
