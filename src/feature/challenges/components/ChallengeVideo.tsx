import { Button } from "assets/components/ui/button";
import { YouTubeBridgeNote } from "components/AppAudio/YouTubeBridgeNote";
import type { ChallengeSyncControls } from "feature/challenges/hooks/useChallengeSyncNudge";
import { SYNC_NUDGE_STEP_MS } from "feature/challenges/hooks/useChallengeSyncNudge";
import type { YouTubeBackingPlayer } from "feature/challenges/hooks/useYouTubeBacking";
import { isYouTubePlayerAlive } from "feature/challenges/hooks/useYouTubeBacking";
import { useStageModeStore } from "feature/exercisePlan/views/PracticeSession/stage/stageModeStore";
import { useEffect } from "react";
import YouTube from "react-youtube";

/** Never changes: react-youtube would rebuild the player, and the run would lose its music. */
const PLAYER_OPTS = {
  width: "100%",
  height: "100%",
  playerVars: {
    // YouTube's own controls stay: its rules don't allow blocking them, and an
    // ad has to be skippable. Only full screen goes — it would hide the tab.
    fs: 0,
    iv_load_policy: 3,
    playsinline: 1,
    rel: 0,
  },
} as const;

interface ChallengeVideoProps {
  videoId: string;
  onPlayer: (player: YouTubeBackingPlayer | null) => void;
  /** The video started playing, whoever started it. */
  onPlay?: () => void;
  /** The admin's controls for the video's start; null for everyone else. */
  sync?: ChallengeSyncControls | null;
}

/**
 * Moves the video's start while the run plays, for the admin — in English,
 * like the admin panel. [ and ] do the same from the keyboard.
 */
const SyncNudgeRow = ({ sync }: { sync: ChallengeSyncControls }) => (
  // The buttons never take focus: Space must stay the session's play key, not click one again.
  <div
    onMouseDown={(event) => event.preventDefault()}
    className='flex flex-wrap items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1.5'>
    <span className='px-1 text-xs font-semibold text-zinc-400'>Tab start</span>
    <Button
      size='sm'
      variant='ghost'
      onClick={() => sync.onNudge(-SYNC_NUDGE_STEP_MS)}
      aria-label='Tab starts 10 ms earlier in the video'>
      −{SYNC_NUDGE_STEP_MS}
    </Button>
    <span className='w-16 text-center text-xs font-bold tabular-nums text-white'>
      {sync.movedMs > 0 ? "+" : ""}
      {sync.movedMs} ms
    </span>
    <Button
      size='sm'
      variant='ghost'
      onClick={() => sync.onNudge(SYNC_NUDGE_STEP_MS)}
      aria-label='Tab starts 10 ms later in the video'>
      +{SYNC_NUDGE_STEP_MS}
    </Button>
    <Button
      size='sm'
      className='ml-auto'
      disabled={!sync.hasUnsaved}
      loading={sync.isSaving}
      onClick={sync.onSave}>
      Save
    </Button>
  </div>
);

/** Back to the session's keys: while the iframe has the focus, they all go to YouTube. */
const releaseFocus = (box: HTMLElement) => {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLIFrameElement) || !box.contains(focused)) return;
  focused.blur();
  window.focus();
};

/**
 * The challenge's video during a play-along run. It fills its place in the page
 * (VideoRunPanel), which YouTube's rules decided: whole and on screen, nothing
 * in front of any part of it, its links and controls working. What belongs to
 * the video but isn't it goes to the free space on its right.
 */
export const ChallengeVideo = ({
  videoId,
  onPlayer,
  onPlay,
  sync = null,
}: ChallengeVideoProps) => {
  const setHasVideo = useStageModeStore((s) => s.setHasVideo);
  useEffect(() => {
    setHasVideo(true);
    return () => setHasVideo(false);
  }, [setHasVideo]);
  // The player goes with this: the session must not keep driving a removed iframe.
  useEffect(() => () => onPlayer(null), [onPlayer]);

  return (
    <>
      <div
        onMouseLeave={(event) => releaseFocus(event.currentTarget)}
        className='h-full w-full'>
        <YouTube
          videoId={videoId}
          opts={PLAYER_OPTS}
          className='h-full w-full'
          onReady={(event) => {
            const player = event.target as YouTubeBackingPlayer;
            // A player react-youtube already tore down (React's double mount in
            // development) still reports ready — only a live one is handed on.
            if (isYouTubePlayerAlive(player)) onPlayer(player);
          }}
          onPlay={onPlay}
          // Taken down or blocked: the player says so itself, and the run no longer waits for it.
          onError={() => onPlayer(null)}
        />
      </div>
      <div
        className='absolute flex flex-col gap-2'
        style={{
          left: "var(--video-notes-left, calc(100% + 24px))",
          top: "var(--video-notes-top, 0px)",
          width: "min(356px, calc(var(--video-side) - 56px))",
        }}>
        {sync && <SyncNudgeRow sync={sync} />}
        <YouTubeBridgeNote className='rounded-lg bg-zinc-900 px-3 py-2 text-xs' />
      </div>
    </>
  );
};
