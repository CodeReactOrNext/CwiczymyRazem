import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { SearchInput } from "components/SearchInput/SearchInput";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { STATUS_CONFIG } from "feature/songs/constants/statusConfig";
import { useInvalidateSongCatalog } from "feature/songs/hooks/useInvalidateSongCatalog";
import { useSongSearch } from "feature/songs/hooks/useSongSearch";
import { useSongsStatusChange } from "feature/songs/hooks/useSongsStatusChange";
import type { UserSongLists } from "feature/songs/hooks/useUserSongs";
import { useUserSongs } from "feature/songs/hooks/useUserSongs";
import { createOrGetSong } from "feature/songs/services/addSong";
import { getSongs } from "feature/songs/services/getSongs";
import type { SpotifySongSuggestion } from "feature/songs/services/searchSpotifySongs";
import type { Song, SongStatus } from "feature/songs/types/songs.type";
import { selectUserAuth, selectUserAvatar } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { ChevronDown, Loader2, Music, Plus, Trash2 } from "lucide-react";
import posthog from "posthog-js";
import { useState } from "react";
import { toast } from "sonner";
import { useAppSelector } from "store/hooks";

interface AddSongModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Starts the search with whatever the player already typed elsewhere. */
  initialQuery?: string;
}

const STATUSES: SongStatus[] = ["wantToLearn", "learning", "learned"];
const EMPTY_LISTS: UserSongLists = { wantToLearn: [], learning: [], learned: [] };
const MANUAL_ROW_ID = "__manual__";

type AddSource = "library" | "spotify" | "typed";

interface SongRowProps {
  title: string;
  subtitle: string;
  coverUrl?: string | null;
  status?: SongStatus;
  isPending?: boolean;
  disabled?: boolean;
  justAdded?: boolean;
  isPickerOpen?: boolean;
  onAdd: () => void;
  onTogglePicker?: () => void;
  onSetStatus?: (status: SongStatus) => void;
  /** Only for songs added in this window — a quick way back from a misclick. */
  onRemove?: () => void;
}

/**
 * One result. Not on the board yet: a "+" key that adds it to Want to Learn.
 * On the board: its list as a key, which opens the three lists to pick from.
 */
const SongRow = ({
  title,
  subtitle,
  coverUrl,
  status,
  isPending,
  disabled,
  justAdded,
  isPickerOpen,
  onAdd,
  onTogglePicker,
  onSetStatus,
  onRemove,
}: SongRowProps) => {
  const { t } = useTranslation("songs");
  const config = status ? STATUS_CONFIG[status] : null;
  const StatusIcon = config?.icon;

  return (
    <div
      className={cn(
        "rounded-lg transition-colors duration-base",
        justAdded ? "bg-emerald-500/10" : "hover:bg-zinc-800/40"
      )}>
      <div className='flex items-center gap-3 p-2'>
        <div className='h-11 w-11 shrink-0 overflow-hidden rounded bg-zinc-800'>
          {coverUrl ? (
            <img src={coverUrl} alt='' className='h-full w-full object-cover' />
          ) : (
            <div className='flex h-full w-full items-center justify-center text-zinc-600'>
              <Music className='h-4 w-4' />
            </div>
          )}
        </div>
        <div className='min-w-0 flex-1'>
          <p translate='no' className='truncate text-sm font-semibold text-white'>
            {title}
          </p>
          <p translate='no' className='truncate text-xs text-zinc-500'>
            {subtitle}
          </p>
        </div>
        {status && StatusIcon ? (
          <Button
            variant='ghost'
            size='sm'
            onClick={onTogglePicker}
            aria-expanded={isPickerOpen}
            className='shrink-0'>
            <StatusIcon className={config.color} />
            <span className='hidden sm:inline'>{t(`add_modal.status.${status}.label`)}</span>
            <ChevronDown className={cn("transition-transform", isPickerOpen && "rotate-180")} />
          </Button>
        ) : (
          <Button
            variant='subtle'
            size='icon'
            onClick={onAdd}
            disabled={disabled}
            aria-label={t("add_modal.add_aria", { title })}
            className='shrink-0'>
            {isPending ? <Loader2 className='animate-spin' /> : <Plus />}
          </Button>
        )}
      </div>

      {status && isPickerOpen && onSetStatus && (
        <div className='flex flex-wrap items-center gap-2 px-2 pb-3 sm:pl-[64px]'>
          <SegmentedControl
            label={t("add_modal.title_status")}
            selected={[status]}
            onSelect={onSetStatus}
            options={STATUSES.map((s) => {
              const Icon = STATUS_CONFIG[s].icon;
              return {
                value: s,
                label: t(`add_modal.status.${s}.label`),
                icon: <Icon size={15} className={STATUS_CONFIG[s].color} />,
              };
            })}
          />
          {onRemove && (
            <Button
              variant='ghost'
              size='icon'
              onClick={onRemove}
              aria-label={t("add_modal.remove_aria", { title })}>
              <Trash2 />
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <p className='px-2 pb-1 pt-5 text-xs font-bold text-zinc-500 first:pt-0'>{children}</p>
);

/**
 * The one place a song gets onto the board: a single search over the library
 * and Spotify, and a "+" on every result. Picking a song never asks anything —
 * it lands in Want to Learn, and the list can be changed on the same row. The
 * window stays open, so several songs go in one after another.
 */
const AddSongModal = ({ isOpen, onClose, initialQuery = "" }: AddSongModalProps) => {
  const { t } = useTranslation("songs");
  const userId = useAppSelector(selectUserAuth);
  const avatar = useAppSelector(selectUserAvatar);
  const queryClient = useQueryClient();
  const invalidateCatalog = useInvalidateSongCatalog();

  const [query, setQuery] = useState("");
  const [wasOpen, setWasOpen] = useState(false);
  // Songs put on the board in this window, newest first.
  const [justAdded, setJustAdded] = useState<Song[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [openPickerId, setOpenPickerId] = useState<string | null>(null);
  // Spotify results stay hidden while the library has matches (they were
  // mostly other versions of the same song); this opens them on request.
  const [showOutside, setShowOutside] = useState(false);

  // Opening carries over what the player already searched for. Adjusted during
  // render (React's pattern for reacting to a prop flip), not in an effect.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setQuery(initialQuery);
      setJustAdded([]);
      setOpenPickerId(null);
      posthog.capture("song_addition_flow", { action: "open", has_query: !!initialQuery });
    }
  }

  const userSongsKey = ["user-songs", userId];
  const { songs: userSongs = EMPTY_LISTS } = useUserSongs(userId);
  const setLists = (lists: UserSongLists) => queryClient.setQueryData(userSongsKey, lists);

  const { handleStatusChange, handleSongRemoval } = useSongsStatusChange({
    userSongs,
    onChange: setLists,
    onTableStatusChange: () => queryClient.invalidateQueries({ queryKey: userSongsKey }),
  });

  const { hasQuery, isSearching, librarySongs, newSongs, typedSong, showTypedRow, hasAnyResult } =
    useSongSearch(query, { includeSpotify: true });

  // Before anything is typed: the library's most played songs, so the window
  // never opens on an empty box.
  const { data: popular } = useQuery({
    queryKey: ["songs", "add-modal-popular"],
    queryFn: () => getSongs("popularity", "desc", "", "", 1, 8),
    enabled: isOpen,
    staleTime: 10 * 60 * 1000,
  });

  const statusOf = (songId: string): SongStatus | undefined =>
    STATUSES.find((s) => userSongs[s].some((song) => song.id === songId));

  const statusLabel = (status: SongStatus) => t(`add_modal.status.${status}.label`);

  const addToBoard = async (song: Song, source: AddSource) => {
    const current = statusOf(song.id);
    if (current) {
      toast(t("add_modal.already_on_board", { list: statusLabel(current) }));
      setOpenPickerId(song.id);
      return;
    }

    // Shown right away; the network write follows.
    const lists = queryClient.getQueryData<UserSongLists>(userSongsKey) ?? EMPTY_LISTS;
    setLists({ ...lists, wantToLearn: [...lists.wantToLearn, song] });
    setJustAdded((prev) => [song, ...prev.filter((s) => s.id !== song.id)]);
    posthog.capture("song_addition_flow", { action: "add", source, song_id: song.id });

    const ok = await handleStatusChange(song.id, "wantToLearn", song.title, song.artist, {
      skipOptimisticUpdate: true,
      successMessage: t("add_modal.added_to", { list: statusLabel("wantToLearn") }),
    });
    if (!ok) {
      const latest = queryClient.getQueryData<UserSongLists>(userSongsKey) ?? EMPTY_LISTS;
      setLists({ ...latest, wantToLearn: latest.wantToLearn.filter((s) => s.id !== song.id) });
      setJustAdded((prev) => prev.filter((s) => s.id !== song.id));
    }
  };

  /** A Spotify result or "as typed": into the library first (or its existing copy), then onto the board. */
  const addNewSong = async (
    rowId: string,
    title: string,
    artist: string,
    spotify: SpotifySongSuggestion | null
  ) => {
    if (!userId) {
      toast.error(t("must_be_logged_in"));
      return;
    }
    if (pendingId) return;
    setPendingId(rowId);
    try {
      const { song, created } = await createOrGetSong(
        title,
        artist,
        userId,
        avatar,
        spotify ? { coverUrl: spotify.coverUrl, spotifyId: spotify.spotifyId } : undefined
      );
      if (created) invalidateCatalog();
      await addToBoard(song, spotify ? "spotify" : "typed");
    } catch (error) {
      console.error("Adding a song failed:", error);
      toast.error(t("error_adding_song"));
    } finally {
      setPendingId(null);
    }
  };

  const setStatus = (song: Song, status: SongStatus) => {
    setOpenPickerId(null);
    if (statusOf(song.id) === status) return;
    posthog.capture("song_addition_flow", { action: "set_status", status, song_id: song.id });
    handleStatusChange(song.id, status, song.title, song.artist, {
      successMessage: t("add_modal.moved_to", { list: statusLabel(status) }),
    });
  };

  const removeJustAdded = async (song: Song) => {
    setOpenPickerId(null);
    setJustAdded((prev) => prev.filter((s) => s.id !== song.id));
    posthog.capture("song_addition_flow", { action: "remove", song_id: song.id });
    await handleSongRemoval(song.id);
  };

  const handleClose = () => {
    posthog.capture("song_addition_flow", { action: "done", added_count: justAdded.length });
    onClose();
  };

  const justAddedIds = new Set(justAdded.map((s) => s.id));

  const renderSong = (song: Song) => (
    <SongRow
      key={song.id}
      title={song.title}
      subtitle={song.artist}
      coverUrl={song.coverUrl}
      status={statusOf(song.id)}
      justAdded={justAddedIds.has(song.id)}
      isPickerOpen={openPickerId === song.id}
      disabled={!userId}
      onAdd={() => addToBoard(song, "library")}
      onTogglePicker={() => setOpenPickerId((id) => (id === song.id ? null : song.id))}
      onSetStatus={(status) => setStatus(song, status)}
      onRemove={justAddedIds.has(song.id) ? () => removeJustAdded(song) : undefined}
    />
  );

  // New songs (Spotify, "as typed") only when the library has nothing for the
  // query — otherwise a hurried "+" on "Come As You Are - Live" made a second
  // copy of a song that was right above it.
  const canOfferNew = !isSearching && (librarySongs.length === 0 || showOutside);
  const hasNewSongs = newSongs.length > 0 || showTypedRow;

  const onBoard = librarySongs.filter((s) => statusOf(s.id));
  const inLibrary = librarySongs.filter((s) => !statusOf(s.id));
  const popularToShow = ((popular?.songs ?? []) as Song[])
    .filter((s) => !statusOf(s.id))
    .slice(0, 6);

  const addedLabel =
    justAdded.length === 0
      ? t("add_modal.added_none")
      : justAdded.length === 1
        ? t("add_modal.added_one")
        : t("add_modal.added_many", { count: justAdded.length });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className='flex h-[92dvh] flex-col gap-0 sm:h-[min(680px,calc(100dvh-4rem))] sm:max-w-xl sm:overflow-hidden'>
        <DialogHeader className='pr-12 text-left'>
          <DialogTitle className='font-sans text-2xl font-bold text-white'>
            {t("add_modal.title_info")}
          </DialogTitle>
          <DialogDescription className='sr-only'>{t("add_modal.search_placeholder")}</DialogDescription>
        </DialogHeader>

        <SearchInput
          autoFocus
          containerClassName='mt-5'
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpenPickerId(null);
            setShowOutside(false);
          }}
          onClear={() => {
            setQuery("");
            setShowOutside(false);
          }}
          clearLabel={t("add_modal.clear")}
          placeholder={t("add_modal.search_placeholder")}
          aria-label={t("add_modal.search_placeholder")}
          icon={isSearching ? Loader2 : undefined}
          iconClassName={isSearching ? "animate-spin" : undefined}
        />

        <div
          className='custom-scrollbar -mx-2 mt-4 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2'
          aria-live='polite'>
          {!hasQuery ? (
            <>
              {justAdded.length > 0 && (
                <>
                  <SectionLabel>{t("add_modal.section_just_added")}</SectionLabel>
                  {justAdded.map(renderSong)}
                </>
              )}
              {popularToShow.length > 0 && (
                <>
                  <SectionLabel>{t("add_modal.section_popular")}</SectionLabel>
                  {popularToShow.map(renderSong)}
                </>
              )}
              <p className='px-2 pb-2 pt-5 text-xs text-zinc-500'>{t("add_modal.cant_find")}</p>
            </>
          ) : (
            <>
              {isSearching && !hasAnyResult && (
                <p className='px-2 py-8 text-center text-sm text-zinc-500'>{t("searching")}</p>
              )}

              {onBoard.length > 0 && (
                <>
                  <SectionLabel>{t("add_modal.section_on_board")}</SectionLabel>
                  {onBoard.map(renderSong)}
                </>
              )}

              {inLibrary.length > 0 && (
                <>
                  <SectionLabel>{t("add_modal.section_library")}</SectionLabel>
                  {inLibrary.map(renderSong)}
                </>
              )}

              {canOfferNew && hasNewSongs && (
                <>
                  <SectionLabel>{t("add_modal.section_new")}</SectionLabel>
                  {newSongs.map((s) => (
                    <SongRow
                      key={s.spotifyId}
                      title={s.title}
                      subtitle={`${s.artist}${s.year ? ` · ${s.year}` : ""}`}
                      coverUrl={s.coverUrl}
                      isPending={pendingId === s.spotifyId}
                      disabled={!!pendingId || !userId}
                      onAdd={() => addNewSong(s.spotifyId, s.title, s.artist, s)}
                    />
                  ))}
                  {showTypedRow && typedSong && (
                    <SongRow
                      title={typedSong.title}
                      subtitle={t("add_modal.add_as_typed", { artist: typedSong.artist })}
                      isPending={pendingId === MANUAL_ROW_ID}
                      disabled={!!pendingId || !userId}
                      onAdd={() =>
                        addNewSong(MANUAL_ROW_ID, typedSong.title, typedSong.artist, null)
                      }
                    />
                  )}
                </>
              )}

              {!isSearching && !hasAnyResult && (
                <p className='px-2 pt-8 text-center text-sm text-zinc-500'>
                  {t("add_modal.nothing_found", { query: query.trim() })}
                </p>
              )}

              {!isSearching && librarySongs.length > 0 && !showOutside && hasNewSongs && (
                <div className='px-2 pt-5'>
                  <Button
                    variant='ghost'
                    size='sm'
                    onClick={() => {
                      setShowOutside(true);
                      posthog.capture("song_addition_flow", { action: "show_outside" });
                    }}>
                    {t("add_modal.not_here")}
                  </Button>
                </div>
              )}

              {!isSearching && !typedSong && (librarySongs.length === 0 || showOutside) && (
                <p className='px-2 pb-2 pt-5 text-xs text-zinc-500'>{t("add_modal.cant_find")}</p>
              )}
            </>
          )}
        </div>

        <div className='mt-4 flex items-center justify-between gap-3'>
          <span className='min-w-0 truncate text-sm text-zinc-400'>{addedLabel}</span>
          <Button onClick={handleClose}>{t("add_modal.done")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AddSongModal;
