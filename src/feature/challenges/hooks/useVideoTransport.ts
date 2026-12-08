import { useCallback, useEffect, useRef } from "react";

import type { YouTubeBackingPlayer } from "./useYouTubeBacking";
import { sendToYouTube } from "./useYouTubeBacking";

/**
 * Right after the session stops, the video may still report a play that was on
 * its way (or come back from being scrubbed). That is no wish to start again.
 */
const SETTLE_MS = 1000;

interface UseVideoTransportOptions {
  player: YouTubeBackingPlayer | null;
  isRunning: boolean;
  /** A start would be welcome now: no result or setup window is up. */
  canStart: boolean;
  /** The session's own play key. */
  toggle: () => void;
  /** A start is already waiting for the video (useYouTubeStartHold). */
  isHolding: () => boolean;
}

/**
 * The video is an ordinary YouTube player, with its own play and pause. Whoever
 * uses them means the run: the session pauses and starts with the video.
 */
export function useVideoTransport(options: UseVideoTransportOptions) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const { isRunning } = options;
  const stoppedAtRef = useRef(0);
  useEffect(() => {
    if (!isRunning) stoppedAtRef.current = Date.now();
  }, [isRunning]);

  const onVideoPaused = useCallback(() => {
    if (latest.current.isRunning) latest.current.toggle();
  }, []);

  const onVideoPlay = useCallback(() => {
    const now = latest.current;
    if (now.isRunning || now.isHolding()) return;
    if (Date.now() - stoppedAtRef.current < SETTLE_MS) {
      sendToYouTube(now.player, (alive) => alive.pauseVideo());
      return;
    }
    if (now.canStart) now.toggle();
  }, []);

  return { onVideoPaused, onVideoPlay };
}
