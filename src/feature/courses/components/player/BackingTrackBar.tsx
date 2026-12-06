import { Button } from "assets/components/ui/button";
import { Slider } from "assets/components/ui/slider";
import { cn } from "assets/lib/utils";
import { courseMediaCrossOrigin } from "feature/courses/services/coursesBridge";
import { useTranslation } from "hooks/useTranslation";
import { Minus, Pause, Play, Plus, Repeat, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatClock } from "../../utils/courseProgress";

const MIN_RATE = 0.5;
const MAX_RATE = 1.25;
const RATE_STEP = 0.05;

const ON_KEY = "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200";

interface BackingTrackBarProps {
  /** An rq-media:// address of an audio file from the course folder. */
  src: string;
  title: string;
  onClose: () => void;
  /** So the lesson can stop its video when the track starts. */
  onPlayingChange: (isPlaying: boolean) => void;
}

/**
 * A backing track from the course folder, to play along to: tempo without a
 * change of pitch, and repeat. It is its own small player: the session's
 * backing engine follows a tab's clock, and a lesson has none.
 */
export const BackingTrackBar = ({ src, title, onClose, onPlayingChange }: BackingTrackBarProps) => {
  const { t } = useTranslation("courses");
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [isLooping, setIsLooping] = useState(true);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  };

  const changeRate = (direction: 1 | -1) =>
    setRate((current) => {
      const next = Math.round((current + direction * RATE_STEP) * 100) / 100;
      return Math.min(MAX_RATE, Math.max(MIN_RATE, next));
    });

  const setPlaying = (playing: boolean) => {
    setIsPlaying(playing);
    onPlayingChange(playing);
  };

  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-zinc-800/50 p-3'>
      <audio
        ref={audioRef}
        crossOrigin={courseMediaCrossOrigin()}
        src={src}
        loop={isLooping}
        preload='metadata'
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <Button
        size='icon-sm'
        onClick={toggle}
        aria-label={t(isPlaying ? "player.pause" : "player.play")}>
        {isPlaying ? <Pause fill='currentColor' /> : <Play fill='currentColor' />}
      </Button>
      <div className='min-w-40 flex-1 space-y-2'>
        <p className='truncate text-sm font-medium text-zinc-100'>{title}</p>
        <div className='flex items-center gap-3'>
          <Slider
            aria-label={title}
            value={[time]}
            max={duration || 1}
            step={1}
            onValueChange={([seconds]) => {
              if (audioRef.current) audioRef.current.currentTime = seconds;
              setTime(seconds);
            }}
          />
          <span className='shrink-0 text-[13px] tabular-nums text-zinc-400'>
            {formatClock(time)} / {formatClock(duration)}
          </span>
        </div>
      </div>
      <div className='flex items-center gap-1' role='group' aria-label={t("files.tempo")}>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={() => changeRate(-1)}
          disabled={rate <= MIN_RATE}
          aria-label={t("files.slower")}>
          <Minus />
        </Button>
        <span className='w-12 text-center text-sm font-medium tabular-nums text-zinc-100'>
          {Math.round(rate * 100)}%
        </span>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={() => changeRate(1)}
          disabled={rate >= MAX_RATE}
          aria-label={t("files.faster")}>
          <Plus />
        </Button>
      </div>
      <Button
        variant='ghost'
        size='icon-sm'
        onClick={() => setIsLooping((value) => !value)}
        aria-pressed={isLooping}
        aria-label={t("files.loop_track")}
        className={cn(isLooping && ON_KEY)}>
        <Repeat />
      </Button>
      <Button variant='ghost' size='icon-sm' onClick={onClose} aria-label={t("files.close_track")}>
        <X />
      </Button>
    </div>
  );
};
