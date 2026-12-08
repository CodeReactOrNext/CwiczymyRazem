import type { YouTubeBackingPlayer } from "feature/challenges/hooks/useYouTubeBacking";
import { readFromYouTube, sendToYouTube } from "feature/challenges/hooks/useYouTubeBacking";
import type { SyncVideo } from "feature/tabSync/services/syncPlayer";

const STATES: Record<number, "playing" | "paused" | "ended"> = { 0: "ended", 1: "playing", 2: "paused" };

/** A YouTube player as the sync tool drives one. */
export const youtubeSyncVideo = (player: YouTubeBackingPlayer): SyncVideo => ({
  start: (sec, rate) => {
    // 50%, 75% and 100% are speeds YouTube has itself, at the same pitch.
    sendToYouTube(player, (alive) => alive.setPlaybackRate(rate));
    sendToYouTube(player, (alive) => alive.seekTo(sec, true));
    sendToYouTube(player, (alive) => alive.playVideo());
  },
  pause: () => sendToYouTube(player, (alive) => alive.pauseVideo()),
  setVolume: (volume) => sendToYouTube(player, (alive) => alive.setVolume?.(Math.round(volume * 100))),
  read: async () => {
    const state = await readFromYouTube(player, (alive) => alive.getPlayerState());
    const sec = await readFromYouTube(player, (alive) => alive.getCurrentTime());
    if (state === null || sec === null) return null;
    return { sec, state: STATES[state] ?? "waiting" };
  },
});
