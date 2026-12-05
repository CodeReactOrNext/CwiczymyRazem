import { cn } from "assets/lib/utils";
import { CourseProgressBar } from "feature/courses/components/CourseProgressBar";
import { StateDot } from "feature/exercisePlan/views/PracticeSession/components/StateDot";
import { youtubeThumbnail } from "feature/improv/utils/improvLink";
import { ChevronDown, FileAudio } from "lucide-react";
import { useState } from "react";

import { JAM_STEP_COUNT } from "../data/jamChecklist";
import { useJamText } from "../hooks/useJamText";
import { MAX_JAM_TRACKS } from "../services/jamRoom.service";
import type { JamTrack } from "../types/jam.types";
import { barChords } from "../utils/jamChords";

/** The tile at the start of a row: the video's thumbnail, the first chord, or a file. */
export const TrackCover = ({ track }: { track: JamTrack }) => {
  if (track.source === "youtube" && track.youtubeId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a 120px thumbnail from YouTube's CDN
      <img
        src={youtubeThumbnail(track.youtubeId)}
        alt=''
        className='h-12 w-12 shrink-0 rounded-lg object-cover'
      />
    );
  }
  if (track.source === "file") {
    return (
      <span className='flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300'>
        <FileAudio className='h-5 w-5' />
      </span>
    );
  }
  const first = barChords(track.bars[0] ?? "")[0] ?? "";
  return (
    <span className='flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-800 px-1 text-sm font-bold text-zinc-100'>
      {first}
    </span>
  );
};

export const useTrackMeta = () => {
  const { t, styleName } = useJamText();
  return (track: JamTrack) =>
    [
      t(`source.${track.source}`),
      track.style && track.source === "generate" ? styleName(track.style) : null,
      track.bpm ? t("track.bpm", { bpm: track.bpm }) : null,
    ]
      .filter(Boolean)
      .join(" · ");
};

interface JamTrackListProps {
  tracks: JamTrack[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The player's backing tracks, each with how far along its path it is. The
 * selected one's progress is in the header next to it, so its row leaves it
 * out. On a phone the list folds into one row, so the player and the path
 * stay near the top; tapping it opens the rest.
 */
export const JamTrackList = ({ tracks, selectedId, onSelect }: JamTrackListProps) => {
  const { t } = useJamText();
  const meta = useTrackMeta();
  const [expanded, setExpanded] = useState(false);
  const full = tracks.length >= MAX_JAM_TRACKS;
  const current = tracks.find((track) => track.id === selectedId) ?? tracks[0];

  return (
    <div className='rounded-lg bg-zinc-900/40 p-2 lg:space-y-3'>
      <div className='hidden items-baseline justify-between px-2.5 pt-2 lg:flex'>
        <h2 className='text-base font-semibold text-zinc-100'>{t("list.title")}</h2>
        <span className='text-sm tabular-nums text-zinc-400'>{tracks.length}</span>
      </div>

      {current && (
        <button
          type='button'
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className='flex w-full items-center gap-3 rounded-lg p-2.5 text-left outline-none transition-colors hover:bg-zinc-800/60 focus-visible:ring-1 focus-visible:ring-ring lg:hidden'>
          <TrackCover track={current} />
          <span className='min-w-0 flex-1'>
            <span className='block truncate text-sm font-semibold text-zinc-100'>{t("list.title")}</span>
            <span className='mt-1 block truncate text-xs text-zinc-400'>{t("list.count", { count: tracks.length })}</span>
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-zinc-400 transition-transform", expanded && "rotate-180")} />
        </button>
      )}

      <ul className={cn("space-y-1", expanded ? "mt-1 lg:mt-0" : "hidden lg:block")}>
        {tracks.map((track) => {
          const selected = track.id === selectedId;
          return (
            <li key={track.id}>
              <button
                type='button'
                aria-current={selected || undefined}
                onClick={() => {
                  onSelect(track.id);
                  setExpanded(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg p-2.5 text-left outline-none transition-colors focus-visible:ring-1 focus-visible:ring-ring",
                  selected ? "bg-emerald-500/15" : "hover:bg-zinc-800/60",
                )}>
                <TrackCover track={track} />
                <span className='min-w-0 flex-1 space-y-1.5'>
                  <span className='flex items-center gap-2'>
                    <span className='truncate text-sm font-semibold text-zinc-100'>{track.name}</span>
                    {selected && <StateDot on />}
                  </span>
                  <span className='block truncate text-xs text-zinc-400'>{meta(track)}</span>
                  {!selected && (
                    <span className='flex items-center gap-2'>
                      <CourseProgressBar
                        thin
                        value={track.done.length / JAM_STEP_COUNT}
                        label={t("list.progress", { done: track.done.length, total: JAM_STEP_COUNT })}
                        className='flex-1'
                      />
                      <span className='text-xs font-semibold tabular-nums text-zinc-400'>
                        {t("list.progress", { done: track.done.length, total: JAM_STEP_COUNT })}
                      </span>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {full && <p className='px-2.5 pb-2 text-xs leading-relaxed text-zinc-400'>{t("list.full", { max: MAX_JAM_TRACKS })}</p>}
    </div>
  );
};
