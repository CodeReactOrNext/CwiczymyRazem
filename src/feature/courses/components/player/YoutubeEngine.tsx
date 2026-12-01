import { cn } from "assets/lib/utils";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { YouTubeProps } from "react-youtube";
import YouTube from "react-youtube";

import type { MediaEngineProps, MediaHandle } from "./mediaEngine";

interface YoutubeEngineProps extends MediaEngineProps {
  videoId: string;
}

type YoutubePlayer = Parameters<NonNullable<YouTubeProps["onReady"]>>[0]["target"];

// The IFrame API has no time event: the position is read on a clock. This is
// also what catches a seek made on YouTube's own bar.
const POLL_MS = 250;
const STATE_ENDED = 0;
const STATE_PLAYING = 1;

/** A lesson that lives on YouTube, played through YouTube's own embed. */
export const YoutubeEngine = forwardRef<MediaHandle, YoutubeEngineProps>(
  ({ videoId, startAt, autoPlay, rate, mirrored, onReady, onTime, onPlayingChange, onEnded, onError }, ref) => {
    const playerRef = useRef<YoutubePlayer | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        play: () => playerRef.current?.playVideo(),
        pause: () => playerRef.current?.pauseVideo(),
        seek: (seconds) => playerRef.current?.seekTo(seconds, true),
      }),
      [],
    );

    useEffect(() => {
      playerRef.current?.setPlaybackRate(rate);
    }, [rate]);

    useEffect(() => {
      const interval = setInterval(() => {
        const seconds = playerRef.current?.getCurrentTime?.();
        if (typeof seconds === "number") onTime(seconds);
      }, POLL_MS);
      return () => clearInterval(interval);
    }, [onTime]);

    return (
      <YouTube
        videoId={videoId}
        className={cn("h-full w-full", mirrored && "-scale-x-100")}
        iframeClassName='h-full w-full'
        opts={{
          width: "100%",
          height: "100%",
          playerVars: { start: Math.floor(startAt), autoplay: autoPlay ? 1 : 0, rel: 0, modestbranding: 1, playsinline: 1 },
        }}
        onReady={(event) => {
          playerRef.current = event.target;
          event.target.setPlaybackRate(rate);
          onReady(event.target.getDuration());
        }}
        onStateChange={(event) => {
          onPlayingChange(event.data === STATE_PLAYING);
          if (event.data === STATE_ENDED) onEnded();
        }}
        onError={onError}
      />
    );
  },
);
YoutubeEngine.displayName = "YoutubeEngine";
