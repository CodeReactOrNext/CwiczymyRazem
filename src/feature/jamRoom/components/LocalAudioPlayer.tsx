import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Slider } from "assets/components/ui/slider";
import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useJamText } from "../hooks/useJamText";
import { loadLocalAudio } from "../services/localAudio";

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * A file track, played on the page from this computer's copy (desktop app
 * only). It loops: a backing track is meant to go round while you play.
 */
export const LocalAudioPlayer = ({ trackId }: { trackId: string }) => {
  const { t } = useJamText();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const { data: blob, isLoading } = useQuery({
    queryKey: ["jamLocalAudio", trackId],
    queryFn: () => loadLocalAudio(trackId),
    staleTime: Infinity,
    gcTime: 0,
  });

  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  if (isLoading) return <div className='h-12 animate-pulse rounded-lg bg-zinc-800/50' />;
  if (!url) {
    return <p className='rounded-lg bg-zinc-800/50 px-4 py-3 text-sm text-zinc-300'>{t("track.file_missing")}</p>;
  }

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  return (
    <div className='flex items-center gap-4 rounded-lg bg-zinc-800/50 p-3'>
      <audio
        ref={audioRef}
        src={url}
        loop
        preload='metadata'
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
      />
      <Button size='icon' onClick={toggle} aria-label={t(playing ? "player.pause" : "player.play")}>
        {playing ? <Pause /> : <Play />}
      </Button>
      <Slider
        className='flex-1'
        min={0}
        max={duration || 1}
        step={0.1}
        value={[time]}
        aria-label={t("player.seek")}
        onValueChange={([value]) => {
          if (audioRef.current) audioRef.current.currentTime = value;
          setTime(value);
        }}
      />
      <span className='w-24 shrink-0 text-right text-xs tabular-nums text-zinc-400'>
        {clock(time)} / {clock(duration)}
      </span>
    </div>
  );
};
