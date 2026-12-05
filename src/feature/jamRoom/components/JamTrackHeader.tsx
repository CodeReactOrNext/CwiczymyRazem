import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { CourseProgressBar } from "feature/courses/components/CourseProgressBar";
import { TrackPlayer } from "feature/improv/components/TrackPlayer";
import { MoreHorizontal, Pencil, Play, Square, Trash2 } from "lucide-react";

import { JAM_STEP_COUNT, JAM_STEPS } from "../data/jamChecklist";
import { useJamText } from "../hooks/useJamText";
import type { JamTrack } from "../types/jam.types";
import { formatBars } from "../utils/jamChords";
import { nextStepId } from "../utils/jamProgress";
import { JamBand } from "./JamBand";
import { useTrackMeta } from "./JamTrackList";
import { LocalAudioPlayer } from "./LocalAudioPlayer";

interface JamTrackHeaderProps {
  track: JamTrack;
  /** The desktop app: a file track can play here. */
  localAudio: boolean;
  /** The generated band is playing this track. */
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}

/**
 * The selected track and its player, right over its path: it plays here, and
 * the steps below can be opened and ticked while it does. A generated track
 * has its band, a YouTube one its video, a file the desktop app's player.
 */
export const JamTrackHeader = ({ track, localAudio, playing, onPlayingChange, onEdit, onDelete }: JamTrackHeaderProps) => {
  const { t, stepTitle } = useJamText();
  const meta = useTrackMeta();
  const next = nextStepId(track.done);

  return (
    <section className='space-y-6 rounded-lg bg-zinc-900 p-5 md:p-6'>
      <div className='flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between'>
        <div className='min-w-0 space-y-2'>
          <p className='text-sm text-zinc-400'>{meta(track)}</p>
          <h2 className='text-2xl font-bold leading-tight text-zinc-50'>{track.name}</h2>
          {track.source === "generate" && track.bars.length > 0 && (
            <p className='break-words text-sm font-medium text-zinc-300'>{formatBars(track.bars)}</p>
          )}
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          {track.source === "generate" && track.bars.length > 0 && (
            <Button size='lg' onClick={() => onPlayingChange(!playing)} aria-pressed={playing}>
              {playing ? <Square /> : <Play />}
              <span>{t(playing ? "track.stop" : "track.play")}</span>
            </Button>
          )}
          {playing && <JamBand track={track} />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant='ghost' size='icon' aria-label={t("track.options")}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className='h-4 w-4' />
                {t("track.edit")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete} className='text-red-300 focus:text-red-200'>
                <Trash2 className='h-4 w-4' />
                {t("track.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {track.source === "youtube" && track.youtubeId && <TrackPlayer youtubeId={track.youtubeId} title={track.name} />}

      {track.source === "file" &&
        (localAudio ? (
          <LocalAudioPlayer trackId={track.id} />
        ) : (
          <p className='rounded-lg bg-zinc-800/50 px-4 py-3 text-sm text-zinc-300'>{t("track.file_desktop_only")}</p>
        ))}

      <div className='space-y-2.5'>
        <div className='flex items-baseline justify-between gap-3'>
          <span className='min-w-0 truncate text-sm font-semibold text-zinc-200'>
            {next === null ? t("track.all_done") : t("track.next", { step: stepTitle(JAM_STEPS[next]) })}
          </span>
          <span className='shrink-0 text-sm tabular-nums text-zinc-400'>
            <span className='text-lg font-bold text-zinc-50'>{track.done.length}</span> / {JAM_STEP_COUNT}
          </span>
        </div>
        <CourseProgressBar
          value={track.done.length / JAM_STEP_COUNT}
          label={t("list.progress", { done: track.done.length, total: JAM_STEP_COUNT })}
        />
      </div>
    </section>
  );
};
