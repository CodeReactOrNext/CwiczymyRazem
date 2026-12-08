import { Button } from "assets/components/ui/button";
import { Input } from "assets/components/ui/input";
import { YouTubeBridgeNote } from "components/AppAudio/YouTubeBridgeNote";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import type { YouTubeBackingPlayer } from "feature/challenges/hooks/useYouTubeBacking";
import {
  isYouTubePlayerAlive,
  readFromYouTube,
} from "feature/challenges/hooks/useYouTubeBacking";
import { youtubeSyncVideo } from "feature/challenges/utils/youtubeSyncVideo";
import type { SyncVideo } from "feature/tabSync/services/syncPlayer";
import { useAppAudioBridgeStatus } from "hooks/useAppAudioBridgeStatus";
import { AudioLines } from "lucide-react";
import { useEffect, useState } from "react";
import YouTube from "react-youtube";

const PLAYER_OPTS = {
  width: "320",
  height: "200",
  // The tool's own transport drives it.
  playerVars: {
    controls: 0,
    disablekb: 1,
    fs: 0,
    iv_load_policy: 3,
    playsinline: 1,
    rel: 0,
  },
} as const;

export type SyncSource = "recording" | "youtube";

interface ChallengeSyncAsideProps {
  youtubeId: string;
  /** The player once it has loaded, null when it goes. Keep it stable. */
  onVideo: (video: SyncVideo | null, durationSec: number) => void;
  /** With a recording on disk: which of the two is heard, and how far apart they start. */
  recording: {
    source: SyncSource;
    onSource: (source: SyncSource) => void;
    shiftMs: number;
    onShift: (shiftMs: number) => void;
  } | null;
  /** Playing the video once to get its waveform. */
  listening: {
    /** Seconds heard so far; null when not listening. */
    sec: number | null;
    durationSec: number;
    /** The waveform is there already. */
    isDone: boolean;
    onStart: () => void;
    onCancel: () => void;
  };
  /** By ear: the last bar placed (0 for none) of all of them. */
  placedBar: number;
  totalBars: number;
  /** Desktop only: a file from disk needs the app. */
  onAddRecording?: () => void;
}

const ShiftControls = ({
  shiftMs,
  onShift,
}: {
  shiftMs: number;
  onShift: (shiftMs: number) => void;
}) => {
  // "-" on its way to "-250" is no number yet.
  const [text, setText] = useState<string | null>(null);
  const step = (delta: number) => (
    <Button
      size='sm'
      variant='ghost'
      className='px-2 tabular-nums'
      onClick={() => onShift(shiftMs + delta)}>
      {delta > 0 ? "+" : "−"}
      {Math.abs(delta)}
    </Button>
  );
  return (
    <div className='space-y-2'>
      <p className='text-xs text-zinc-400'>
        The video starts later than the recording by (ms):
      </p>
      <div className='flex items-center gap-1'>
        {step(-100)}
        {step(-10)}
        <Input
          aria-label='Video starts later by, in ms'
          className='min-w-0 flex-1 text-center tabular-nums'
          value={text ?? shiftMs}
          onChange={(event) => {
            setText(event.target.value);
            const value = Number(event.target.value);
            if (event.target.value.trim() && Number.isFinite(value))
              onShift(value);
          }}
          onBlur={() => setText(null)}
        />
        {step(10)}
        {step(100)}
      </div>
      <p className='text-xs text-zinc-500'>
        Video behind the click: go up. Ahead of it: go down.
      </p>
    </div>
  );
};

const fmtTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const ListeningProgress = ({
  sec,
  durationSec,
  onCancel,
}: {
  sec: number;
  durationSec: number;
  onCancel: () => void;
}) => (
  <div className='space-y-3'>
    <div className='flex items-center justify-between text-sm'>
      <span className='font-bold text-white'>Listening…</span>
      <span className='tabular-nums text-zinc-400'>
        {fmtTime(sec)} / {fmtTime(durationSec)}
      </span>
    </div>
    <div className='relative h-2.5 overflow-hidden rounded-full bg-zinc-800'>
      <div
        className='absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-[width] duration-base'
        style={{ width: `${Math.min(100, (sec / durationSec) * 100)}%` }}>
        <div className='absolute inset-x-1.5 top-[2px] h-[2px] rounded-full bg-white/35' />
      </div>
    </div>
    <p className='text-xs leading-relaxed text-zinc-500'>
      Let it play to the end, without other sounds in the app.
    </p>
    <Button variant='ghost' size='sm' onClick={onCancel}>
      Cancel
    </Button>
  </div>
);

/**
 * The challenge's YouTube video beside the sync tool's lane, in English like
 * the rest of the owner's tools. The tool plays it; one listen draws its
 * waveform, and until then the bars go in by ear. With a recording from disk
 * the video is there to check that the sync fits what players will hear.
 */
export const ChallengeSyncAside = ({
  youtubeId,
  onVideo,
  recording,
  listening,
  placedBar,
  totalBars,
  onAddRecording,
}: ChallengeSyncAsideProps) => {
  // The app's sound goes out through the ASIO interface: YouTube is silent then.
  const isSilenced = !!useAppAudioBridgeStatus()?.active;
  useEffect(() => () => onVideo(null, 0), [onVideo]);

  const listenButton = (label: string, variant: "default" | "ghost") => (
    <Button
      variant={variant}
      disabled={isSilenced || !listening.durationSec}
      onClick={listening.onStart}>
      <AudioLines />
      {label}
    </Button>
  );

  return (
    <aside className='flex w-[320px] shrink-0 flex-col gap-5 overflow-y-auto pb-1'>
      {/* Clicks pass through: one on the video would pause it under the tool. */}
      <div className='pointer-events-none h-[200px] shrink-0 overflow-hidden rounded-lg bg-black'>
        <YouTube
          videoId={youtubeId}
          opts={PLAYER_OPTS}
          onReady={(event) => {
            const player = event.target as YouTubeBackingPlayer;
            if (!isYouTubePlayerAlive(player)) return;
            void readFromYouTube(
              player,
              (alive) => alive.getDuration?.() ?? 0,
            ).then((duration) => {
              if (isYouTubePlayerAlive(player))
                onVideo(youtubeSyncVideo(player), duration ?? 0);
            });
          }}
        />
      </div>
      <YouTubeBridgeNote className='text-xs' />

      {recording ? (
        <>
          <div className='space-y-2'>
            <p className='text-xs text-zinc-400'>Play</p>
            <SegmentedControl
              label='What plays'
              options={[
                { value: "recording", label: "Recording" },
                { value: "youtube", label: "YouTube" },
              ]}
              selected={[recording.source]}
              onSelect={(value) => recording.onSource(value as SyncSource)}
            />
          </div>
          {recording.source === "youtube" ? (
            <ShiftControls
              shiftMs={recording.shiftMs}
              onShift={recording.onShift}
            />
          ) : (
            <p className='text-xs leading-relaxed text-zinc-500'>
              Sync the bars on the recording, then switch to YouTube and line
              the video up with the click. Players hear the video.
            </p>
          )}
        </>
      ) : listening.sec !== null ? (
        <ListeningProgress
          sec={listening.sec}
          durationSec={listening.durationSec}
          onCancel={listening.onCancel}
        />
      ) : listening.isDone ? (
        <>
          <p className='text-sm leading-relaxed text-zinc-300'>
            The bars are synced automatically. Play it and listen to the click.
            A beat or a bar out: drag a bar line with Shift, everything moves.
            Out from one place on: put that bar right and press Sync
            automatically, the rest follows.
          </p>
          <div>{listenButton("Listen again", "ghost")}</div>
        </>
      ) : (
        <>
          <div className='space-y-3'>
            {listenButton("Get the waveform", "default")}
            <p className='text-xs leading-relaxed text-zinc-500'>
              Plays the video once
              {listening.durationSec
                ? ` (${fmtTime(listening.durationSec)})`
                : ""}{" "}
              and draws what it hears, so the bars can sync automatically. Only
              the outline stays on this computer, not the sound.
            </p>
          </div>
          <div className='space-y-2 text-sm leading-relaxed'>
            <p className='font-bold text-white'>Or by ear</p>
            <p className='text-zinc-400'>
              Space plays the video. Press T on the first beat of bar 1, then on
              the first beat of a bar every few bars.
            </p>
            {placedBar > 0 && (
              <p className='text-zinc-400'>
                Placed up to bar{" "}
                <span className='font-bold tabular-nums text-white'>
                  {placedBar}
                </span>{" "}
                of {totalBars}
              </p>
            )}
          </div>
          {onAddRecording && (
            <div>
              <Button variant='ghost' size='sm' onClick={onAddRecording}>
                Use an audio file instead
              </Button>
            </div>
          )}
        </>
      )}
    </aside>
  );
};
