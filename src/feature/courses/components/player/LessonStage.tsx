import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Slider } from "assets/components/ui/slider";
import { cn } from "assets/lib/utils";
import { YouTubeBridgeNote } from "components/AppAudio/YouTubeBridgeNote";
import { useTranslation } from "hooks/useTranslation";
import {
  Check,
  ChevronRight,
  Maximize,
  Minimize,
  Minus,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RectangleHorizontal,
  Repeat,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useCourseCache } from "../../hooks/useCourses";
import { saveLessonDuration, saveLessonProgress } from "../../services/courseRepository";
import { courseMediaUrl, getCoursesApi } from "../../services/coursesBridge";
import type { Course, CourseLesson } from "../../types/course.types";
import type { AbLoop } from "../../utils/abLoop";
import { loopJump, MIN_LOOP_SEC, moveLoopPoint } from "../../utils/abLoop";
import { DONE_AT_FRACTION, formatClock, formatClockPrecise, isLessonDone } from "../../utils/courseProgress";
import { readLessonLoop, storeLessonLoop } from "../../utils/loopStore";
import { CourseMetronomeBar } from "./CourseMetronomeBar";
import { LocalVideoEngine } from "./LocalVideoEngine";
import type { MediaHandle } from "./mediaEngine";
import { MAX_RATE, MIN_RATE, PLAYBACK_RATES, RATE_STEP_FILE, RATE_STEP_YOUTUBE, snapRate } from "./mediaEngine";
import type { PlayerSettings } from "./playerSettings";
import { YoutubeEngine } from "./YoutubeEngine";

const SKIP_SEC = 5;
const SAVE_EVERY_MS = 5000;
/** How far one press of − or + moves a loop point. */
const NUDGE_SEC = 0.1;
/** The rest before a loop starts again, when the player wants one. */
const LOOP_GAP_MS = 1000;

const ON_KEY = "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200";
const TOOL_ROW = "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-zinc-900 px-3 py-2.5";

/** "85%", "100%": the same unit as the backing track's speed. */
const rateLabel = (rate: number) => `${Math.round(rate * 100)}%`;

/** A key's name after its label, in the tooltip: "Loop A–B · L". */
const withKey = (label: string, key: string) => `${label} · ${key}`;

/** The one row of tools under the controls; only one is open at a time. */
type Tool = "speed" | "loop" | "metronome";

interface LoopPointProps {
  name: "A" | "B";
  seconds: number | null;
  onSetHere: () => void;
  onNudge: (delta: number) => void;
}

/** One end of the loop: its time (press to move it to now) and a nudge either way. */
const LoopPoint = ({ name, seconds, onSetHere, onNudge }: LoopPointProps) => {
  const { t } = useTranslation("courses");
  return (
    <div className='flex items-center gap-1'>
      <Button
        variant='ghost'
        size='sm'
        onClick={onSetHere}
        title={withKey(t("player.loop_set_here", { point: name }), name === "A" ? "[" : "]")}
        className='gap-2 tabular-nums'>
        <span className='font-bold text-zinc-50'>{name}</span>
        {seconds === null ? t("player.loop_set_here", { point: name }) : formatClockPrecise(seconds)}
      </Button>
      {seconds !== null && (
        <>
          <Button
            variant='ghost'
            size='icon-sm'
            onClick={() => onNudge(-NUDGE_SEC)}
            aria-label={t("player.loop_earlier", { point: name })}>
            <Minus />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            onClick={() => onNudge(NUDGE_SEC)}
            aria-label={t("player.loop_later", { point: name })}>
            <Plus />
          </Button>
        </>
      )}
    </div>
  );
};

interface IconKeyProps {
  label: string;
  shortcut: string;
  onClick: () => void;
  children: ReactNode;
  on?: boolean;
}

/** A small key at the end of the position bar: wide video, full screen. */
const IconKey = ({ label, shortcut, onClick, children, on = false }: IconKeyProps) => (
  <Button
    variant='ghost'
    size='icon-sm'
    onClick={onClick}
    aria-pressed={on}
    aria-label={label}
    title={withKey(label, shortcut)}
    className={cn(on && ON_KEY)}>
    {children}
  </Button>
);

interface TakeItemsProps {
  takes: { id: string; title: string }[];
  selected: string;
  onPick: (id: string) => void;
}

/** The videos of one lesson (its own, a slow take), as items of the "…" menu. */
const TakeItems = ({ takes, selected, onPick }: TakeItemsProps) => {
  const { t } = useTranslation("courses");
  return (
    <>
      {takes.map((take) => (
        <DropdownMenuCheckboxItem
          key={take.id}
          checked={selected === take.id}
          onCheckedChange={() => onPick(take.id)}>
          {t("player.take_item", { title: take.title })}
        </DropdownMenuCheckboxItem>
      ))}
    </>
  );
};

/** The lesson after this one, as the end-of-lesson bar names it. */
export interface UpNext {
  number: number;
  title: string;
  durationSec: number | null;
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
   * track, a tab) or the session takes a break: the video gives way.
   */
  pauseSignal: number;
  /** Called while anything is playing, so the session knows the player is here. */
  onActivity: () => void;
  /** The video started: a session on a break picks up again. */
  onPlay: () => void;
  /** False while the session clock is stopped (a break, or the idle question). */
  countsTime: boolean;
  /** The lesson after this one; null on the last. */
  upNext: UpNext | null;
  onNextLesson: () => void;
  onPreviousLesson: () => void;
  /** The last lesson ended and the player is done with the course. */
  onFinish: () => void;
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
  onPlay,
  countsTime,
  upNext,
  onNextLesson,
  onPreviousLesson,
  onFinish,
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
  const [hasEnded, setHasEnded] = useState(false);
  const [hasError, setHasError] = useState(false);
  // The loop left on this lesson last time is back where it was.
  const [loop, setLoopState] = useState<AbLoop | null>(() => readLessonLoop(courseId, lessonId));
  const [tool, setTool] = useState<Tool | null>(() =>
    settings.metronome ? "metronome" : loop ? "loop" : null,
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Which video of the lesson is on screen: its own, or another take of it
  // (the slow one). The saved position belongs to the lesson's own video.
  const variants = lesson.variants ?? [];
  const [source, setSource] = useState({ id: lessonId, startAt, autoPlay });
  const isMain = source.id === lessonId;
  const sourceIsExternal = isMain
    ? lesson.external
    : (variants.find((variant) => variant.id === source.id)?.external ?? false);
  const rateStep = lesson.videoId ? RATE_STEP_YOUTUBE : RATE_STEP_FILE;

  const stageRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<MediaHandle>(null);
  const timeRef = useRef(startAt);
  const mainPosRef = useRef(startAt);
  const countsTimeRef = useRef(countsTime);
  const autoDoneRef = useRef(isDone);
  const gapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Sets the loop and remembers it for this lesson (the lesson's own video only). */
  const setLoop = (next: AbLoop | null) => {
    setLoopState(next);
    if (isMain) storeLessonLoop(courseId, lessonId, next);
  };

  useEffect(() => {
    countsTimeRef.current = countsTime;
  }, [countsTime]);

  useEffect(() => {
    if (pauseSignal > 0) handleRef.current?.pause();
  }, [pauseSignal]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(
    () => () => {
      if (gapTimerRef.current) clearTimeout(gapTimerRef.current);
    },
    [],
  );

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

  // Quietly: the Done key turning green, and the bar at the end of the lesson, say it.
  const setDone = useCallback(
    (done: boolean) => {
      autoDoneRef.current = done;
      void saveLessonProgress(courseId, lessonId, { done, pos: mainPosRef.current }).then(store);
    },
    [courseId, lessonId, store],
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
    (reported: number) => {
      const jumpTo = loopJump(loop, timeRef.current, reported);
      if (jumpTo !== null) {
        handleRef.current?.seek(jumpTo);
        // A second's rest before the next time round, to get the hands back in place.
        if (settings.loopGap && !gapTimerRef.current) {
          handleRef.current?.pause();
          gapTimerRef.current = setTimeout(() => {
            gapTimerRef.current = null;
            handleRef.current?.play();
          }, LOOP_GAP_MS);
        }
      }
      const seconds = jumpTo ?? reported;
      timeRef.current = seconds;
      if (isMain) mainPosRef.current = seconds;
      setTime(seconds);
      if (!autoDoneRef.current && duration > 0 && seconds / duration >= DONE_AT_FRACTION) setDone(true);
    },
    [isMain, loop, duration, setDone, settings.loopGap],
  );

  /** Puts another take of the lesson on screen. The lesson's own video picks up where it was. */
  const selectSource = (id: string) => {
    if (id === source.id) return;
    const start = id === lessonId ? mainPosRef.current : 0;
    setSource({ id, startAt: start, autoPlay: true });
    timeRef.current = start;
    setTime(start);
    setDuration(id === lessonId ? (lesson.durationSec ?? 0) : 0);
    // The kept loop belongs to the lesson's own video: back with it, gone on a slow take.
    setLoopState(id === lessonId ? readLessonLoop(courseId, lessonId) : null);
    setIsPlaying(false);
    setHasEnded(false);
    setHasError(false);
  };

  const handlePlayingChange = useCallback(
    (playing: boolean) => {
      setIsPlaying(playing);
      if (playing) {
        setHasEnded(false);
        onActivity();
        onPlay();
      }
    },
    [onActivity, onPlay],
  );

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setHasEnded(true);
    if (!autoDoneRef.current) setDone(true);
  }, [setDone]);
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
      setHasEnded(false);
    },
    [duration, isMain],
  );

  const skip = useCallback((delta: number) => seekTo(timeRef.current + delta), [seekTo]);

  const watchAgain = () => {
    seekTo(0);
    handleRef.current?.play();
  };

  const setRate = useCallback(
    (rate: number) => onSettingsChange({ rate: snapRate(rate, rateStep) }),
    [onSettingsChange, rateStep],
  );

  const toggleTool = (next: Tool) => setTool((current) => (current === next ? null : next));

  // A–B: the first press marks A where the video is, the second marks B and
  // the stretch starts repeating. Either end can be moved afterwards.
  // Plain functions: the React Compiler memoizes them (a manual useCallback over `loop` it could not keep).
  const setLoopPoint = (point: "a" | "b", seconds: number) => {
    setTool("loop");
    if (point === "a") {
      // A new A after B would leave nothing to repeat: B goes, to be set again.
      const b = loop?.b ?? null;
      setLoop({ a: seconds, b: b !== null && seconds < b - MIN_LOOP_SEC ? b : null });
      return;
    }
    if (!loop) {
      setLoop({ a: 0, b: Math.max(seconds, MIN_LOOP_SEC) });
    } else if (seconds <= loop.a + MIN_LOOP_SEC) {
      toast(t("player.loop_too_early"));
    } else {
      setLoop({ a: loop.a, b: seconds });
    }
  };

  const nudgeLoopPoint = (point: "a" | "b", delta: number) => {
    if (!loop) return;
    const from = point === "a" ? loop.a : loop.b;
    if (from === null) return;
    const moved = moveLoopPoint(loop, point, from + delta, duration);
    setLoop(moved);
    // Moving A shows where the loop now starts.
    if (point === "a") seekTo(moved.a);
  };

  /** Sets A, then B; on a finished loop it brings the row back, or clears the loop when the row is up. */
  const pressLoop = () => {
    if (!loop) setLoopPoint("a", timeRef.current);
    else if (loop.b === null) setLoopPoint("b", timeRef.current);
    else if (tool !== "loop") setTool("loop");
    else setLoop(null);
  };

  const clearLoop = () => {
    setLoop(null);
    setTool(null);
  };

  const openMetronome = () => {
    onSettingsChange({ metronome: true });
    setTool("metronome");
  };

  const closeMetronome = () => {
    onSettingsChange({ metronome: false });
    setTool(null);
  };

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void stageRef.current?.requestFullscreen().catch(() => {});
  }, []);

  const toggleWide = useCallback(() => onSettingsChange({ wide: !settings.wide }), [onSettingsChange, settings.wide]);

  // What each key does, as of the last render: the listener below is added once and reads it from here.
  const keyActionsRef = useRef<Record<string, () => void>>({});
  useEffect(() => {
    keyActionsRef.current = {
      " ": togglePlay,
      k: togglePlay,
      ArrowLeft: () => skip(-SKIP_SEC),
      ArrowRight: () => skip(SKIP_SEC),
      "[": () => setLoopPoint("a", timeRef.current),
      "]": () => setLoopPoint("b", timeRef.current),
      l: pressLoop,
      "-": () => setRate(settings.rate - rateStep),
      "=": () => setRate(settings.rate + rateStep),
      "+": () => setRate(settings.rate + rateStep),
      t: toggleWide,
      f: toggleFullscreen,
      n: onNextLesson,
      p: onPreviousLesson,
    };
  });

  // Keys, unless they belong to a control that has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select, [role='slider'], [role='menu'], [role='dialog']")) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const action = keyActionsRef.current[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const loopLabel = loop && loop.b === null ? t("player.loop_set_end") : t("player.loop");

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
    <div
      ref={stageRef}
      className={cn("space-y-5", isFullscreen && "flex h-full flex-col gap-4 space-y-0 bg-zinc-950 p-4 sm:p-6")}>
      <div
        className={cn(
          "relative overflow-hidden rounded-lg bg-black",
          isFullscreen ? "min-h-0 flex-1" : "aspect-video",
          // Wide: the whole page across, but never taller than the window leaves room for.
          settings.wide && !isFullscreen && "max-h-[calc(100dvh-15rem)] w-full",
        )}>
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

      {lesson.videoId && !sourceIsExternal && !hasError && <YouTubeBridgeNote />}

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
                    width: `${(Math.max((loop.b ?? time) - loop.a, 0) / duration) * 100}%`,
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
            {/* Where a video player keeps them: at the end of the bar, out of the practice keys' way. */}
            <div className='flex shrink-0 items-center gap-1'>
              {!isFullscreen && (
                <span className='hidden lg:inline-flex'>
                  <IconKey label={t("player.wide")} shortcut='T' onClick={toggleWide} on={settings.wide}>
                    <RectangleHorizontal />
                  </IconKey>
                </span>
              )}
              <IconKey
                label={t(isFullscreen ? "player.exit_fullscreen" : "player.fullscreen")}
                shortcut='F'
                onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize /> : <Maximize />}
              </IconKey>
            </div>
          </div>

          {hasEnded ? (
            // The end of the lesson: what's next, in place of the controls. No countdown, no autoplay.
            <div className='flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-zinc-900 px-4 py-3.5'>
              <span className='flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-zinc-950'>
                <Check className='h-4 w-4' strokeWidth={3} aria-hidden='true' />
              </span>
              <div className='min-w-0 flex-1 space-y-0.5'>
                <p className='text-base font-semibold text-zinc-50'>
                  {upNext ? t("player.lesson_done", { number: lessonNumber }) : t("player.course_done")}
                </p>
                <p className='truncate text-[13px] tabular-nums text-zinc-400'>
                  {upNext
                    ? t("player.up_next", { number: upNext.number, title: upNext.title }) +
                      (upNext.durationSec !== null ? ` · ${formatClock(upNext.durationSec)}` : "")
                    : t("player.course_done_body")}
                </p>
              </div>
              <Button variant='ghost' onClick={watchAgain}>
                <RotateCcw />
                {t("player.watch_again")}
              </Button>
              {upNext ? (
                <Button onClick={onNextLesson}>
                  {t("player.next_lesson")}
                  <ChevronRight />
                </Button>
              ) : (
                <Button onClick={onFinish}>{t("player.end")}</Button>
              )}
            </div>
          ) : (
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                size='icon'
                onClick={togglePlay}
                aria-label={t(isPlaying ? "player.pause" : "player.play")}
                title={withKey(t(isPlaying ? "player.pause" : "player.play"), t("player.key_space"))}>
                {isPlaying ? <Pause fill='currentColor' /> : <Play fill='currentColor' />}
              </Button>
              <Button
                variant='ghost'
                size='icon'
                onClick={() => skip(-SKIP_SEC)}
                aria-label={t("player.back5")}
                title={withKey(t("player.back5"), "←")}>
                <RotateCcw />
              </Button>
              <Button
                variant='ghost'
                size='icon'
                onClick={() => skip(SKIP_SEC)}
                aria-label={t("player.forward5")}
                title={withKey(t("player.forward5"), "→")}>
                <RotateCw />
              </Button>
              <Button
                variant='ghost'
                onClick={() => toggleTool("speed")}
                aria-expanded={tool === "speed"}
                aria-label={`${t("player.speed")} ${rateLabel(settings.rate)}`}
                title={withKey(t("player.speed"), "− / =")}
                className={cn("px-3 tabular-nums", settings.rate !== 1 && ON_KEY)}>
                {rateLabel(settings.rate)}
              </Button>
              <Button
                variant='ghost'
                onClick={pressLoop}
                aria-pressed={loop !== null}
                title={withKey(t("player.loop_hint"), "L")}
                className={cn("px-3", loop && ON_KEY)}>
                <Repeat />
                {loopLabel}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant='ghost' size='icon' aria-label={t("player.more")} title={t("player.more")}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start' className='min-w-52'>
                  <DropdownMenuItem onSelect={openMetronome}>{t("player.metronome")}</DropdownMenuItem>
                  <DropdownMenuCheckboxItem
                    checked={settings.mirrored}
                    onCheckedChange={(mirrored) => onSettingsChange({ mirrored })}>
                    {t("player.mirror")}
                  </DropdownMenuCheckboxItem>
                  {/* The lesson's other takes (the slow one) one press away, not in a submenu. */}
                  {variants.length > 0 && (
                    <TakeItems
                      takes={[{ id: lessonId, title: t("player.take_main") }, ...variants]}
                      selected={source.id}
                      onPick={selectSource}
                    />
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <div className='ml-auto'>{doneKey}</div>
            </div>
          )}

          {tool === "speed" && (
            <div role='group' aria-label={t("player.speed")} className={TOOL_ROW}>
              <span className='w-14 text-base font-semibold tabular-nums text-zinc-50'>
                {rateLabel(settings.rate)}
              </span>
              <Slider
                aria-label={t("player.speed")}
                value={[settings.rate]}
                min={MIN_RATE}
                max={MAX_RATE}
                step={rateStep}
                onValueChange={([rate]) => setRate(rate)}
                className='w-40 sm:w-56'
              />
              <div className='flex items-center gap-1'>
                {PLAYBACK_RATES.map((rate) => (
                  <Button
                    key={rate}
                    variant='ghost'
                    size='sm'
                    onClick={() => setRate(rate)}
                    aria-pressed={settings.rate === rate}
                    className={cn("tabular-nums", settings.rate === rate && ON_KEY)}>
                    {rateLabel(rate)}
                  </Button>
                ))}
              </div>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={() => setTool(null)}
                aria-label={t("player.close_speed")}
                className='ml-auto'>
                <X />
              </Button>
            </div>
          )}

          {tool === "loop" && loop && (
            <div role='group' aria-label={t("player.loop")} className={TOOL_ROW}>
              <LoopPoint
                name='A'
                seconds={loop.a}
                onSetHere={() => setLoopPoint("a", timeRef.current)}
                onNudge={(delta) => nudgeLoopPoint("a", delta)}
              />
              <LoopPoint
                name='B'
                seconds={loop.b}
                onSetHere={() => setLoopPoint("b", timeRef.current)}
                onNudge={(delta) => nudgeLoopPoint("b", delta)}
              />
              <Button
                variant='ghost'
                size='sm'
                onClick={() => onSettingsChange({ loopGap: !settings.loopGap })}
                aria-pressed={settings.loopGap}
                className={cn(settings.loopGap && ON_KEY)}>
                {settings.loopGap && <Check />}
                {t("player.loop_gap")}
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={clearLoop}
                aria-label={t("player.loop_clear")}
                className='ml-auto'>
                <X />
              </Button>
            </div>
          )}
        </>
      )}

      {/* A lesson that plays elsewhere still gets ticked off here. */}
      {!hasVideo && <div className='flex'>{doneKey}</div>}

      {/* Stays mounted while another tool is up, so the click keeps going. */}
      {settings.metronome && (
        <div className={cn(tool !== "metronome" && "hidden")}>
          <CourseMetronomeBar onClose={closeMetronome} onStart={onActivity} />
        </div>
      )}
    </div>
  );
};
