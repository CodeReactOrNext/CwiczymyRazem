import { cn } from "assets/lib/utils";
import { courseMediaCrossOrigin } from "feature/courses/services/coursesBridge";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

import type { MediaEngineProps, MediaHandle } from "./mediaEngine";

interface LocalVideoEngineProps extends MediaEngineProps {
  /** An rq-media:// address of a lesson file (see coursesBridge.courseMediaUrl). */
  src: string;
}

// Resuming a few seconds before the end would only replay the outro.
const RESUME_MARGIN_SEC = 3;

/** A lesson file from the player's disk, streamed by the desktop app. Slowed down, it keeps its pitch. */
export const LocalVideoEngine = forwardRef<MediaHandle, LocalVideoEngineProps>(
  ({ src, startAt, autoPlay, rate, mirrored, onReady, onTime, onPlayingChange, onEnded, onError }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          // Rejects when the load is interrupted by a lesson change: nothing to do.
          void videoRef.current?.play().catch(() => {});
        },
        pause: () => videoRef.current?.pause(),
        seek: (seconds) => {
          if (videoRef.current) videoRef.current.currentTime = seconds;
        },
      }),
      [],
    );

    useEffect(() => {
      if (videoRef.current) videoRef.current.playbackRate = rate;
    }, [rate]);

    return (
      <video
        ref={videoRef}
        crossOrigin={courseMediaCrossOrigin()}
        src={src}
        preload='metadata'
        playsInline
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (startAt > 0 && startAt < video.duration - RESUME_MARGIN_SEC) video.currentTime = startAt;
          video.playbackRate = rate;
          onReady(video.duration);
          if (autoPlay) void video.play().catch(() => {});
        }}
        onTimeUpdate={(event) => onTime(event.currentTarget.currentTime)}
        onPlay={() => onPlayingChange(true)}
        onPause={() => onPlayingChange(false)}
        onEnded={onEnded}
        onError={onError}
        onClick={(event) => {
          const video = event.currentTarget;
          if (video.paused) void video.play().catch(() => {});
          else video.pause();
        }}
        className={cn("h-full w-full cursor-pointer bg-black object-contain", mirrored && "-scale-x-100")}
      />
    );
  },
);
LocalVideoEngine.displayName = "LocalVideoEngine";
