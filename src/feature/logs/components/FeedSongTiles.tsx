import { cn } from "assets/lib/utils";
import { FEED_CARD_KEY } from "feature/logs/components/feedCard";
import {
  SONG_ARTIST_SM_CLASS,
  SONG_TITLE_SM_CLASS,
  SongThumb,
} from "feature/songs/components/SongRow/SongRow";
import type { SongTierInfo } from "feature/songs/hooks/useSongTiers";
import { useTranslation } from "hooks/useTranslation";
import Link from "next/link";
import { useState } from "react";

/** Songs a session lists before the rest fold behind "Show more". */
const VISIBLE_SONGS = 8;

interface FeedSong {
  songId?: string;
  songTitle: string;
  songArtist: string;
}

/** A song's cover at the one size the feed uses. */
export const FeedSongCover = ({ coverUrl }: { coverUrl?: string }) => (
  <SongThumb coverUrl={coverUrl} className='h-12 w-12 md:h-12 md:w-12' />
);

/** The songs of a session that played several, each by its cover instead of one long sentence. */
export const FeedSongTiles = ({
  songs,
  infoById,
}: {
  songs: FeedSong[];
  infoById: Record<string, SongTierInfo>;
}) => {
  const { t } = useTranslation("feed");
  const [isExpanded, setIsExpanded] = useState(false);
  const shownSongs = isExpanded ? songs : songs.slice(0, VISIBLE_SONGS);
  const hiddenCount = songs.length - shownSongs.length;

  return (
    <>
      <ul className='grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-x-5'>
        {shownSongs.map((song) => {
          const body = (
            <>
              <FeedSongCover
                coverUrl={song.songId ? infoById[song.songId]?.coverUrl : undefined}
              />
              <span className='min-w-0 flex-1'>
                <span
                  className={cn(
                    "block transition-colors group-hover/song:text-cyan-400",
                    SONG_TITLE_SM_CLASS,
                  )}>
                  {song.songTitle}
                </span>
                <span className={cn("mt-0.5 block", SONG_ARTIST_SM_CLASS)}>
                  {song.songArtist}
                </span>
              </span>
            </>
          );
          const key = song.songId || `${song.songArtist}-${song.songTitle}`;
          const name = `${song.songArtist} - ${song.songTitle}`;

          return (
            <li key={key} title={name} className='min-w-0'>
              {song.songId ? (
                <Link
                  href={`/songs?view=management&songId=${song.songId}`}
                  className='group/song flex min-w-0 items-center gap-3'>
                  {body}
                </Link>
              ) : (
                <span className='flex min-w-0 items-center gap-3'>{body}</span>
              )}
            </li>
          );
        })}
      </ul>
      {hiddenCount > 0 && (
        <button
          type='button'
          onClick={() => setIsExpanded(true)}
          className={cn(FEED_CARD_KEY, "mt-3")}>
          {t("show_more_count", { count: hiddenCount })}
        </button>
      )}
    </>
  );
};
