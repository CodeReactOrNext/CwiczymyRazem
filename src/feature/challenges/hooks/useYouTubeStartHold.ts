import { useStageModeStore } from "feature/exercisePlan/views/PracticeSession/stage/stageModeStore";
import { useCallback, useEffect, useMemo, useRef } from "react";

import type { YouTubeBackingPlayer } from "./useYouTubeBacking";
import { isYouTubePlayerAlive, readFromYouTube, sendToYouTube, YOUTUBE_STATE } from "./useYouTubeBacking";

const POLL_MS = 100;
/** The video has to have moved this far (s) to count as playing: an ad or a spinner doesn't move it. */
const MOVED_SEC = 0.1;
/** A video that starts quicker than this needs no explanation. */
const SAY_SO_AFTER_MS = 1000;

export interface StartHold {
  /** Runs `start` once the video plays — at once when it already has. Takes over from a hold still on. */
  hold: (start: () => void) => void;
  /** Lets go of a start being held; false when there was none. */
  cancel: () => boolean;
  isHolding: () => boolean;
}

/**
 * Holds the run's first start until its video really plays. The first play of
 * a YouTube video may open with an ad, which the player has to be able to watch
 * or skip — a tab that counted in over it would run off without its music.
 */
export function useYouTubeStartHold(player: YouTubeBackingPlayer | null): StartHold {
  const setVideoStarting = useStageModeStore((s) => s.setVideoStarting);
  /** The player that has played once: its later starts are instant. */
  const playedRef = useRef<YouTubeBackingPlayer | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);

  // A hold doesn't outlive its player, nor the session.
  useEffect(() => () => releaseRef.current?.(), [player]);

  const hold = useCallback(
    (start: () => void) => {
      releaseRef.current?.();
      if (!player || !isYouTubePlayerAlive(player) || playedRef.current === player) {
        start();
        return;
      }
      let isOver = false;
      let from: number | null = null;
      const check = async () => {
        const state = await readFromYouTube(player, (alive) => alive.getPlayerState());
        const time = await readFromYouTube(player, (alive) => alive.getCurrentTime());
        if (isOver) return;
        if (state !== YOUTUBE_STATE.playing || time === null) {
          from = null;
          return;
        }
        if (from === null || time < from) {
          from = time;
          return;
        }
        if (time - from < MOVED_SEC) return;
        playedRef.current = player;
        releaseRef.current?.();
        start();
      };
      const poll = window.setInterval(() => void check(), POLL_MS);
      const sayso = window.setTimeout(() => setVideoStarting(true), SAY_SO_AFTER_MS);
      releaseRef.current = () => {
        isOver = true;
        window.clearInterval(poll);
        window.clearTimeout(sayso);
        setVideoStarting(false);
        releaseRef.current = null;
      };
      sendToYouTube(player, (alive) => alive.playVideo());
    },
    [player, setVideoStarting],
  );

  const cancel = useCallback(() => {
    if (!releaseRef.current) return false;
    releaseRef.current();
    sendToYouTube(player, (alive) => alive.pauseVideo());
    return true;
  }, [player]);

  const isHolding = useCallback(() => releaseRef.current !== null, []);

  return useMemo(() => ({ hold, cancel, isHolding }), [hold, cancel, isHolding]);
}
