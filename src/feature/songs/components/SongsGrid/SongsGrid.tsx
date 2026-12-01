import { Button } from "assets/components/ui/button";
import { SongCard } from "feature/songs/components/SongsGrid/SongCard";
import { SongCardRow, SongRowSkeleton } from "feature/songs/components/SongsGrid/SongCardRow";
import { SongCardSkeleton } from "feature/songs/components/SongsGrid/SongCardSkeleton";
import { SongsTableEmpty } from "feature/songs/components/SongsTable/components/SongsTableEmpty";
import { ITEMS_PER_PAGE } from "feature/songs/hooks/useSongs";
import { useSongsStatusChange } from "feature/songs/hooks/useSongsStatusChange";
import type { UserSongProgress } from "feature/songs/services/userSongProgress.service";
import type { Song, SongPart, SongStatus } from "feature/songs/types/songs.type";
import { useTranslation } from "hooks/useTranslation";
import posthog from "posthog-js";

interface SongsGridProps {
  songs: Song[];
  isLoading?: boolean;
  hasFilters: boolean;
  currentPage: number;
  hasMore: boolean;
  onPageChange: (page: number) => void;
  onAddSong: () => void;
  onStatusChange: () => void;
  onPractice?: (song: Song) => void;
  onOpenDetails: (song: Song) => void;
  userSongs: {
    wantToLearn: Song[];
    learning: Song[];
    learned: Song[];
  };
  updateUserSongsCache: (songs: {
    wantToLearn: Song[];
    learning: Song[];
    learned: Song[];
  }) => void;
  progressMap?: Record<string, UserSongProgress>;
  onPartsChange?: (songId: string, parts: SongPart[]) => void;
}

export const SongsGrid = ({
  songs,
  isLoading,
  currentPage,
  hasMore,
  onPageChange,
  onAddSong,
  hasFilters,
  onStatusChange,
  onPractice,
  onOpenDetails,
  userSongs,
  updateUserSongsCache,
  progressMap,
  onPartsChange,
}: SongsGridProps) => {
  const { t } = useTranslation("songs");

  const { handleStatusChange, handleSongRemoval } = useSongsStatusChange({
    onChange: updateUserSongsCache,
    userSongs,
    onTableStatusChange: onStatusChange,
  });

  // Adding a library song that isn't in the collection yet: handleStatusChange's
  // optimistic move can't help (it only reshuffles songs already in userSongs), so
  // we insert the full song into the cache here. The sidebar reads the same cache,
  // so it appears instantly; the refetch afterwards reconciles order/progress.
  const handleAddOrMove = (song: Song, status: SongStatus) => {
    const isInCollection =
      userSongs.wantToLearn.some((s) => s.id === song.id) ||
      userSongs.learning.some((s) => s.id === song.id) ||
      userSongs.learned.some((s) => s.id === song.id);

    if (!isInCollection) {
      updateUserSongsCache({
        ...userSongs,
        [status]: [...userSongs[status], song],
      });
      return handleStatusChange(song.id, status, song.title, song.artist, {
        skipOptimisticUpdate: true,
      });
    }
    return handleStatusChange(song.id, status, song.title, song.artist);
  };

  if (!userSongs) {
    return <div>{t("loading")}</div>;
  }

  const getUserStatus = (song: Song): SongStatus | undefined => {
    if (userSongs.wantToLearn.some((s) => s.id === song.id)) return "wantToLearn";
    if (userSongs.learning.some((s) => s.id === song.id)) return "learning";
    if (userSongs.learned.some((s) => s.id === song.id)) return "learned";
    return undefined;
  };

  const openDetails = (song: Song) => {
    posthog.capture("song_library_action", { action: "open_details", song_id: song.id });
    onOpenDetails(song);
  };

  const changeStatus = (song: Song, status: SongStatus | undefined) => {
    if (status) handleAddOrMove(song, status);
    else handleSongRemoval(song.id);
  };

  return (
    <div className='space-y-8 flex flex-col pb-12 transition-all duration-base'>
      {isLoading ? (
        <>
          {/* Phones: Spotify-style list */}
          <div className='space-y-2 sm:hidden'>
            {Array.from({ length: ITEMS_PER_PAGE }).map((_, i) => (
              <SongRowSkeleton key={i} />
            ))}
          </div>
          {/* Tablet / desktop: card grid */}
          <div className='hidden gap-x-5 gap-y-7 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6'>
            {Array.from({ length: ITEMS_PER_PAGE }).map((_, i) => (
              <SongCardSkeleton key={i} />
            ))}
          </div>
        </>
      ) : songs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <SongsTableEmpty hasFilters={hasFilters} onAddSong={onAddSong} />
        </div>
      ) : (
        <>
          {/* Phones: Spotify-style list — the 2-col card grid is too cramped to read. */}
          <div className='space-y-2 sm:hidden animate-in fade-in duration-slow'>
            {songs.map((song) => {
              const userStatus = getUserStatus(song);
              return (
                <SongCardRow
                  key={song.id}
                  song={song}
                  userStatus={userStatus}
                  onOpenDetails={() => openDetails(song)}
                  onStatusChange={(status) => changeStatus(song, status)}
                  onPlay={userStatus && onPractice ? () => onPractice(song) : undefined}
                  parts={progressMap?.[song.id]?.parts ?? []}
                  onPartsChange={
                    onPartsChange ? (parts) => onPartsChange(song.id, parts) : undefined
                  }
                />
              );
            })}
          </div>

          {/* Tablet / desktop: card grid */}
          <div className='hidden gap-x-5 gap-y-7 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 animate-in fade-in duration-slow'>
            {songs.map((song) => {
              const userStatus = getUserStatus(song);
              return (
                <SongCard
                  key={song.id}
                  song={song}
                  userStatus={userStatus}
                  onOpenDetails={() => openDetails(song)}
                  onStatusChange={(status) => changeStatus(song, status)}
                  onPlay={userStatus && onPractice ? () => onPractice(song) : undefined}
                  parts={progressMap?.[song.id]?.parts ?? []}
                  onPartsChange={
                    onPartsChange ? (parts) => onPartsChange(song.id, parts) : undefined
                  }
                />
              );
            })}
          </div>
        </>
      )}

      {/* Pagination Container */}
      <div className='mt-auto pt-8'>
        {(currentPage > 1 || hasMore) && (
          <div className='flex justify-center'>
            <div className='flex items-center gap-4 rounded-lg bg-zinc-800/40 p-2'>
              <Button
                variant="ghost"
                size="lg"
                onClick={() => {
                  posthog.capture("song_library_action", { action: "page_change", direction: "prev", page: currentPage - 1 });
                  onPageChange(currentPage - 1);
                }}
                disabled={currentPage <= 1}
                className="bg-zinc-800/50 hover:bg-zinc-700/50 disabled:opacity-30"
              >
                {t("pagination.previous")}
              </Button>
              
              <div className="text-xs font-bold text-zinc-500 px-2">
                {t("page", { page: currentPage })}
              </div>

              <Button
                variant="ghost"
                size="lg"
                onClick={() => {
                  posthog.capture("song_library_action", { action: "page_change", direction: "next", page: currentPage + 1 });
                  onPageChange(currentPage + 1);
                }}
                disabled={!hasMore}
                className="bg-zinc-800/50 hover:bg-zinc-700/50 disabled:opacity-30"
              >
                {t("pagination.next")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
