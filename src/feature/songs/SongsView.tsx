import type {
  Activators,
  DragEndEvent,
  DragStartEvent,
  SensorInstance,
} from "@dnd-kit/core";
import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove,sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Button, PRESSABLE } from "assets/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "assets/components/ui/select";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import { tabNavItemClass, tabNavListClass } from "components/PageTabs/tabNav";
import { Ripple } from "components/Ripple/Ripple";
import { SearchInput } from "components/SearchInput/SearchInput";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import AddSongModal from "feature/songs/components/AddSongModal/AddSongModal";
import FilterSheet from "feature/songs/components/FilterSheet/FilterSheet";
import { PlaylistsView } from "feature/songs/components/Playlists/PlaylistsView";
import { SkillPowerHero } from "feature/songs/components/SongBoard/SkillPowerHero";
import { SongBoardRow } from "feature/songs/components/SongBoard/SongBoardRow";
import { SongDetailView } from "feature/songs/components/SongBoard/SongDetailView";
import { SongPracticePickerModal } from "feature/songs/components/SongPracticePickerModal/SongPracticePickerModal";
import { SongsGrid } from "feature/songs/components/SongsGrid/SongsGrid";
import { useSongBackingTabs } from "feature/songs/hooks/useSongBackingTabs";
import { useSongs } from "feature/songs/hooks/useSongs";
import { useSongsStatusChange } from "feature/songs/hooks/useSongsStatusChange";
import { useUserSongProgress } from "feature/songs/hooks/useUserSongProgress";
import { getGlobalGenres } from "feature/songs/services/getGlobalMetadata";
import { updateUserSongOrder } from "feature/songs/services/updateUserSongOrder";
import type { Song } from "feature/songs/types/songs.type";
import type { SongStatus } from "feature/songs/types/songs.type";
import { getGatedSkillPower } from "feature/songs/utils/difficulty.utils";
import { getAllTiers,getSongTier } from "feature/songs/utils/getSongTier";
import {
  getEffectiveSongTuning,
  SONG_TUNING_OPTIONS,
  songTuningLabel,
} from "feature/songs/utils/songTuning";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import {
  Guitar,
  LayoutGrid,
  ListMusic,
  Music,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Trophy,
} from "lucide-react";
import { useRouter } from "next/router";
import posthog from "posthog-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppSelector } from "store/hooks";


interface SongsViewProps {
  view?: "explore" | "management" | string;
  initialSongId?: string;
}

// A sensor with no activators never starts a drag. Swapped in for the real
// ones on phones so DndContext always gets the same number of sensors —
// it feeds them to a useEffect deps array, which must not change size.
/** The tuning filter's value for songs nobody marked a tuning for. */
const NO_TUNING = "none";

class InertSensor implements SensorInstance {
  static activators: Activators<object> = [];
  autoScrollEnabled = false;
}

const SongsView = ({ view = "board", initialSongId = "" }: SongsViewProps) => {
  const router = useRouter();
  const { t } = useTranslation("songs");

  const userAuth = useAppSelector(selectUserAuth);

  const [practiceTarget, setPracticeTarget] = useState<Song | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<Song | null>(null);
  const [addSongQuery, setAddSongQuery] = useState("");

  const { progressMap, attachGpFile, detachGpFile, setSongParts, setSongTuning } = useUserSongProgress(
    userAuth ?? null
  );
  const backingTabs = useSongBackingTabs(progressMap);
  const {
    page,
    isLoading,
    userSongs,
    hasFilters,
    searchQuery,
    setSearchQuery,
    isModalOpen,
    filteredSongs,
    setIsModalOpen,
    difficultyFilter,
    handlePageChange,
    tierFilters,
    setTierFilters,
    hasMore,
    refreshSongs,
    sortBy,
    sortDirection,
    genreFilters,
    applyFilters,
    handleResetFilters,
    updateUserSongsCache,
    getSongStatus,
  } = useSongs();
  // What the filter sheet has narrowed — shown as a number on its button.
  const activeFilterCount =
    (difficultyFilter !== "all" ? 1 : 0) + tierFilters.length + genreFilters.length;

  const { handleSongRemoval, handleStatusChange } = useSongsStatusChange({
    userSongs,
    onChange: updateUserSongsCache,
    onTableStatusChange: refreshSongs,
  });

  const skillPower = userSongs?.learned ? getGatedSkillPower(userSongs.learned) : 0;
  const playerTier = getSongTier(skillPower > 0 ? skillPower : '?');

  const totalSongsCount = (userSongs?.wantToLearn?.length || 0) + (userSongs?.learning?.length || 0) + (userSongs?.learned?.length || 0);
  const learnedCount = userSongs?.learned?.length || 0;
  const totalPracticeMs = Object.values(progressMap).reduce((sum, p) => sum + (p?.totalPracticeMs || 0), 0);

  const [availableGenres, setAvailableGenres] = useState<string[]>([]);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  useEffect(() => {
    const fetchGenres = async () => {
      const genres = await getGlobalGenres();
      setAvailableGenres(genres);
    };
    fetchGenres();
  }, []);

  const [activeId, setActiveId] = useState<string | null>(null);
  // The list the card started in. dragOver moves the card across lists in the cache,
  // so by dragEnd findContainer(activeId) already returns the *new* list — we need the
  // original to know whether the status actually changed and must be persisted.
  const dragSourceContainer = useRef<SongStatus | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [boardSearchQuery, setBoardSearchQuery] = useState("");
  // null = "not picked yet", so the board can open on the first tab that actually
  // has songs instead of a permanently empty "Currently learning".
  const [boardTab, setBoardTab] = useState<SongStatus | "all" | null>(null);
  // null = every tuning. Matches what the player plays each song in: their
  // own tuning, else the song's shared one (see feature/songs/utils/songTuning).
  const [boardTuning, setBoardTuning] = useState<string | null>(null);
  // How many board songs sit in each tuning, in the picker's order.
  const boardTuningCounts = useMemo(() => {
    const counts = new Map<string, number>();
    [...userSongs.learning, ...userSongs.wantToLearn, ...userSongs.learned].forEach((song) => {
      // Songs nobody marked count under "none": no tuning is assumed for them.
      const id = getEffectiveSongTuning(song, progressMap[song.id]) ?? NO_TUNING;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    });
    return counts;
  }, [userSongs, progressMap]);
  const boardTuningOptions = SONG_TUNING_OPTIONS.filter((option) => boardTuningCounts.has(option.id));
  // A tuning no song is in any more (the player changed it) stops filtering.
  const activeTuning =
    boardTuning && boardTuningCounts.has(boardTuning) ? boardTuning : null;

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 1024px)");
    setIsMobile(mediaQuery.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  // ?songId only *seeds* the detail view. Without this guard the effect re-opens
  // that song on every userSongs identity change — rating any other song
  // invalidates the songs cache and would yank the user back to the seeded one.
  const seededSongIdRef = useRef<string>("");

  useEffect(() => {
    if (!initialSongId) {
      seededSongIdRef.current = "";
      return;
    }
    if (seededSongIdRef.current === initialSongId) return;
    seededSongIdRef.current = initialSongId;

    const allSongs = [...userSongs.wantToLearn, ...userSongs.learning, ...userSongs.learned];
    const song = allSongs.find(s => s.id === initialSongId);
    if (song) {
      setDetailsTarget(song);
      return;
    }
    const fetchSong = async () => {
      const { getSongById } = await import("feature/songs/services/getSongs");
      const fetchedSong = await getSongById(initialSongId);
      if (fetchedSong) {
        setDetailsTarget(fetchedSong);
      }
    };
    fetchSong();
  }, [initialSongId, userSongs]);

  // Closing the details has to drop ?songId too, otherwise the URL keeps pointing
  // at a song the user already left and the next remount reopens it.
  const closeDetails = () => {
    setDetailsTarget(null);
    if (router.query.songId) {
      const query: Record<string, any> = { ...router.query };
      delete query.songId;
      router.replace({ query }, undefined, { shallow: true });
    }
  };

  // Every "Add songs" key opens the same window, carrying over any search.
  const openAddSongs = (query = "") => {
    setAddSongQuery(query);
    setIsModalOpen(true);
  };

  const disableDnd = isMobile;

  const activeSensors = useSensors(
    useSensor(disableDnd ? InertSensor : PointerSensor, {
      activationConstraint: {
         distance: 8,
      }
    }),
    useSensor(disableDnd ? InertSensor : KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const findContainer = (id: string): SongStatus | undefined => {
    if (id === "wantToLearn" || id === "learning" || id === "learned") return id as SongStatus;
    
    if (userSongs.wantToLearn.find((s) => s.id === id)) return "wantToLearn";
    if (userSongs.learning.find((s) => s.id === id)) return "learning";
    if (userSongs.learned.find((s) => s.id === id)) return "learned";
    
    return undefined;
  };

  const handleDragStart = (event: DragStartEvent) => {
    const id = event.active.id as string;
    dragSourceContainer.current = findContainer(id) ?? null;
    setActiveId(id);
  };

  const handleDragOver = (event: any) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const overId = over?.id as string;

    if (!overId) return;

    const activeContainer = findContainer(activeId);
    const overContainer = findContainer(overId);

    if (!activeContainer || !overContainer || activeContainer === overContainer) {
      return;
    }

    const activeItems = userSongs[activeContainer];
    const overItems = userSongs[overContainer];
    const activeIndex = activeItems.findIndex((s) => s.id === activeId);
    const overIndex = overItems.findIndex((s) => s.id === overId);

    let newIndex;
    if (overId in userSongs) {
      newIndex = overItems.length;
    } else {
      const isBelowLastItem =
        over &&
        overIndex === overItems.length - 1 &&
        event.activatorEvent.offsetY > 0;

      const modifier = isBelowLastItem ? 1 : 0;
      newIndex = overIndex >= 0 ? overIndex + modifier : overItems.length;
    }

    const activeSong = activeItems[activeIndex];
    const newActiveItems = activeItems.filter((_, i) => i !== activeIndex);
    const newOverItems = [...overItems];
    newOverItems.splice(newIndex, 0, activeSong);

    updateUserSongsCache({
      ...userSongs,
      [activeContainer]: newActiveItems,
      [overContainer]: newOverItems,
    });
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const overId = over?.id as string;

    setActiveId(null);

    const sourceContainer = dragSourceContainer.current;
    dragSourceContainer.current = null;

    if (!overId || !userAuth) return;

    // dragOver has already moved the card into its target list in the cache,
    // so this is the *final* container the card now lives in.
    const finalContainer = findContainer(activeId);
    if (!finalContainer) return;

    const activeSong = userSongs[finalContainer].find((s) => s.id === activeId);
    if (!activeSong) return;

    if (sourceContainer && sourceContainer !== finalContainer) {
      // Cross-list move: the UI was updated by onDragOver, but the status field
      // still needs to be persisted (updateUserSongOrder only writes `order`),
      // otherwise the next refetch reads the stale status and the card jumps back.
      await handleStatusChange(
        activeId,
        finalContainer,
        activeSong.title,
        activeSong.artist,
        { skipOptimisticUpdate: true, skipRefetch: true }
      );

      await updateUserSongOrder(userAuth, userSongs[sourceContainer]);
      await updateUserSongOrder(userAuth, userSongs[finalContainer]);
    } else {
      // Reorder within the same list.
      const items = userSongs[finalContainer];
      const activeIndex = items.findIndex((s) => s.id === activeId);
      const overIndex = items.findIndex((s) => s.id === overId);

      if (activeIndex !== overIndex && overIndex !== -1) {
        const newItems = arrayMove(items, activeIndex, overIndex);
        updateUserSongsCache({
          ...userSongs,
          [finalContainer]: newItems,
        });
        await updateUserSongOrder(userAuth, newItems);
      }
    }
  };

  const activeSong = useMemo(() => {
    // Search in userSongs
    return [...userSongs.wantToLearn, ...userSongs.learning, ...userSongs.learned]
        .find(s => s.id === activeId);
  }, [activeId, userSongs]);

  // ── Playlists ────────────────────────────────────────────────────────────
  const activePlaylistId = (router.query.playlistId as string) || null;

  const collectionSongs = useMemo(() => {
    const map = new Map<string, Song>();
    [...userSongs.learning, ...userSongs.wantToLearn, ...userSongs.learned].forEach(
      (s) => map.set(s.id, s)
    );
    return Array.from(map.values());
  }, [userSongs]);

  const learnedSongIds = useMemo(
    () => new Set(userSongs.learned.map((s) => s.id)),
    [userSongs.learned]
  );

  const handleOpenPlaylist = (playlistId: string | null) => {
    const query: Record<string, any> = { ...router.query, view: "playlists" };
    if (playlistId) query.playlistId = playlistId;
    else delete query.playlistId;
    router.push({ query }, undefined, { shallow: true });
  };

  const handleSwitchView = (v: string) => {
    const query: Record<string, any> = { ...router.query, view: v };
    delete query.playlistId;
    delete query.songId;
    router.push({ query }, undefined, { shallow: true });
    setDetailsTarget(null);
  };

  const resolvePlaylistSong = async (songId: string): Promise<Song | null> => {
    const local = collectionSongs.find((s) => s.id === songId);
    if (local) return local;
    const { getSongById } = await import("feature/songs/services/getSongs");
    return getSongById(songId);
  };

  const openSongFromPlaylist = async (songId: string) => {
    const song = await resolvePlaylistSong(songId);
    if (song) setDetailsTarget(song);
  };

  const practiceSongFromPlaylist = async (songId: string) => {
    const song = await resolvePlaylistSong(songId);
    if (song) setPracticeTarget(song);
  };






  return (
    <>
      {/* On phones the view ends exactly at the bottom nav; with the layout's
          matching bottom padding the shell is exactly 100dvh and doesn't scroll. */}
      <div className="flex flex-col h-[calc(100dvh-var(--mobile-nav-height))] md:h-[calc(100dvh-8rem)] overflow-hidden">
        <DndContext
          sensors={activeSensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <main className={cn(
            "flex-1 min-h-0 overflow-y-auto no-scrollbar relative bg-black/20",
            // Playlists view manages its own padding so the header hue wash can bleed to the edges.
            !detailsTarget && view !== 'playlists' ? PAGE_CONTENT : ""
          )}>
            {/* View switcher — Board / Explore / Playlists. Scrolls away with the content instead of pinning as a second header bar. */}
            {!detailsTarget && (
              <div className={cn(
                tabNavListClass,
                "mb-6",
                // Same offsets as the PAGE_CONTENT the other views get from
                // <main>, so the tabs don't jump when switching views.
                view === 'playlists' ? "mx-6 mt-6 w-auto md:mx-8 lg:mx-10" : ""
              )}>
                {(
                  [
                    { key: "board", label: t("learning_section.board"), icon: LayoutGrid },
                    { key: "explore", label: t("learning_section.explore"), icon: Search },
                    { key: "playlists", label: t("learning_section.playlists"), icon: ListMusic },
                  ] as const
                ).map((tab) => {
                  const isActive = view === tab.key || (tab.key === "board" && view !== "explore" && view !== "playlists");
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => handleSwitchView(tab.key)}
                      className={cn(
                        tabNavItemClass(isActive),
                        // flex-1 until sm so the three tabs fill the phone width
                        // instead of leaving dead space on the right.
                        "relative flex-1 justify-center overflow-hidden sm:flex-none sm:justify-start"
                      )}
                    >
                      <Ripple />
                      <Icon size={16} />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}

            {detailsTarget ? (
              <div className="flex flex-col">
                <SongDetailView
                  song={detailsTarget}
                  progress={progressMap[detailsTarget.id] ?? null}
                  status={getSongStatus(detailsTarget.id)}
                  onPractice={(song) => setPracticeTarget(song)}
                  onRemove={async (id) => {
                      await handleSongRemoval(id);
                      closeDetails();
                  }}
                  onStatusChange={handleStatusChange}
                  onPartsChange={setSongParts}
                  onTuningChange={setSongTuning}
                  onBack={closeDetails}
                  backLabel={
                    view === 'playlists' ? t('view.back_to_playlist') :
                    view === 'board' ? t('view.back_to_board') :
                    t('view.back_to_explore')
                  }
                  showBackOnDesktop
                />
              </div>
            ) : view === 'board' ? (
              <div className="space-y-4 animate-in fade-in-50 slide-in-from-bottom-4 duration-slow sm:space-y-10">
                <SkillPowerHero
                  skillPower={skillPower}
                  playerTier={playerTier}
                  learnedCount={learnedCount}
                  totalCount={totalSongsCount}
                  totalPracticeMs={totalPracticeMs}
                />

                {totalSongsCount > 0 && (
                  // Phones: one row — the search field (count inside it, the
                  // way a native list shows it) and an Add key beside it.
                  <div className="flex items-center gap-2 sm:justify-between sm:gap-3">
                    <div className="relative flex-1 sm:max-w-xs">
                      <SearchInput
                        value={boardSearchQuery}
                        onChange={(e) => setBoardSearchQuery(e.target.value)}
                        placeholder={t("view.search_yours")}
                        aria-label={t("view.search_yours")}
                        className="pr-12 sm:pr-3"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold tabular-nums text-zinc-500 sm:hidden">
                        {totalSongsCount}
                      </span>
                    </div>
                    <Select
                      value={activeTuning ?? "any"}
                      onValueChange={(value) => setBoardTuning(value === "any" ? null : value)}>
                      <SelectTrigger
                        aria-label={t("view.filter_by_tuning")}
                        className={cn(
                          PRESSABLE,
                          // Icon, label, then the chevron pushed to the far edge.
                          "h-10 w-auto shrink-0 justify-start gap-2 border-0 border-b-black/30 px-3 text-sm font-semibold sm:mr-auto sm:min-w-[11rem] [&>svg:last-child]:ml-auto",
                          activeTuning ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20" : "text-zinc-200",
                        )}>
                        <Guitar size={15} aria-hidden className='shrink-0 opacity-70' />
                        {/* Explicit label: Radix only knows an item's text once the menu has mounted. */}
                        <SelectValue>
                          {activeTuning === NO_TUNING
                            ? t("view.no_tuning")
                            : activeTuning
                              ? songTuningLabel(activeTuning)
                              : t("view.any_tuning")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='any'>{t("view.any_tuning")}</SelectItem>
                        {boardTuningOptions.map((option) => (
                          <SelectItem key={option.id} value={option.id}>
                            {songTuningLabel(option.id)}
                            <span className='ml-2 tabular-nums text-zinc-500'>
                              {boardTuningCounts.get(option.id)}
                            </span>
                          </SelectItem>
                        ))}
                        {boardTuningCounts.has(NO_TUNING) && (
                          <SelectItem value={NO_TUNING}>
                            {t("view.no_tuning")}
                            <span className='ml-2 tabular-nums text-zinc-500'>
                              {boardTuningCounts.get(NO_TUNING)}
                            </span>
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="subtle"
                      size="icon"
                      onClick={() => openAddSongs()}
                      aria-label={t("view.add_songs")}
                      className="shrink-0 text-zinc-200 sm:hidden">
                      <Plus />
                    </Button>
                  </div>
                )}

                <div className="space-y-4 sm:space-y-10">
                  {totalSongsCount > 0 && (() => {
                    const query = boardSearchQuery.toLowerCase().trim();
                    const matchesQuery = (song: Song) =>
                      (!activeTuning ||
                        (getEffectiveSongTuning(song, progressMap[song.id]) ?? NO_TUNING) === activeTuning) &&
                      (!query ||
                        song.title.toLowerCase().includes(query) ||
                        song.artist.toLowerCase().includes(query));

                    const statusSections = [
                      {
                        key: "learning",
                        title: t("view.sections.learning"),
                        short: t("view.sections_short.learning"),
                        icon: <Play size={15} className="fill-current" />,
                        songs: userSongs.learning.filter(matchesQuery),
                      },
                      {
                        key: "wantToLearn",
                        title: t("view.sections.wantToLearn"),
                        short: t("view.sections_short.wantToLearn"),
                        icon: <Music size={15} />,
                        songs: userSongs.wantToLearn.filter(matchesQuery),
                      },
                      {
                        key: "learned",
                        title: t("view.sections.learned"),
                        short: t("view.sections_short.learned"),
                        icon: <Trophy size={15} />,
                        songs: userSongs.learned.filter(matchesQuery),
                      },
                    ] as const;
                    const sections = [
                      {
                        key: "all",
                        title: t("view.sections.all"),
                        short: t("view.sections_short.all"),
                        icon: <ListMusic size={15} />,
                        songs: statusSections.flatMap((section) => section.songs),
                      },
                      ...statusSections,
                    ] as const;

                    const visibleCount = statusSections.reduce((sum, s) => sum + s.songs.length, 0);
                    // Fall back to the first status tab that has matches so an
                    // empty "Currently learning" never hides the rest of the board.
                    const activeTab =
                      boardTab ?? (statusSections.find((s) => s.songs.length > 0)?.key ?? "learning");
                    const activeSection =
                      sections.find((s) => s.key === activeTab) ?? sections[0];

                    return (
                      <div className="space-y-3 sm:space-y-6">
                        {/* The same switch as every other filter in the app. On a
                            phone the short names keep all three on one line. */}
                        <div className="flex flex-wrap items-center gap-2">
                          <SegmentedControl
                            label={t("view.sections.learning")}
                            selected={[activeTab]}
                            onSelect={setBoardTab}
                            options={sections.map((section) => ({
                              value: section.key,
                              label: section.title,
                              shortLabel: section.short,
                              icon: section.icon,
                              count: section.songs.length,
                            }))}
                          />
                          <Button
                            variant="subtle"
                            size="lg"
                            onClick={() => openAddSongs()}
                            className="ml-auto hidden text-zinc-200 sm:inline-flex">
                            <Plus />
                            {t("view.add_songs")}
                          </Button>
                        </div>

                        {activeSection.songs.length > 0 ? (
                          <div className="space-y-3">
                            {activeSection.songs.map((song) => (
                              <SongBoardRow
                                key={song.id}
                                song={song}
                                progress={progressMap[song.id] ?? null}
                                hasBacking={
                                  backingTabs
                                    ? backingTabs.has(progressMap[song.id]?.gpFileId ?? "")
                                    : undefined
                                }
                                onOpenDetails={() => setDetailsTarget(song)}
                                onPractice={() => setPracticeTarget(song)}
                                onPartsChange={(parts) => setSongParts(song.id, parts)}
                              />
                            ))}
                          </div>
                        ) : query ? (
                          <EmptyState
                            mood='lookAround'
                            title={t("view.no_match", { query: boardSearchQuery })}
                            description={
                              visibleCount > 0
                                ? t("view.check_other_tabs")
                                : t("view.try_different")
                            }
                          />
                        ) : (
                          <EmptyState
                            icon={activeSection.icon}
                            title={t("view.section_empty", { section: activeSection.title })}
                            description={t("view.section_empty_hint")}
                          />
                        )}
                      </div>
                    );
                  })()}

                  {totalSongsCount === 0 && (
                    <EmptyState
                      mood='lookAround'
                      title={t("view.board_empty")}
                      description={t("view.board_empty_hint")}
                      action={
                        <Button onClick={() => openAddSongs()}>
                          <Plus />
                          {t("view.add_songs")}
                        </Button>
                      }
                    />
                  )}
                </div>
              </div>
            ) : view === 'playlists' ? (
              <PlaylistsView
                activePlaylistId={activePlaylistId}
                onOpenPlaylist={handleOpenPlaylist}
                collectionSongs={collectionSongs}
                learnedSongIds={learnedSongIds}
                onPracticeSong={practiceSongFromPlaylist}
                onOpenSong={openSongFromPlaylist}
              />
            ) : (
              <div className="space-y-6 animate-in fade-in-50 duration-base">
                {/* Tier Selection Grid */}
                <SegmentedControl
                  label={t("view.filter_by_tier")}
                  multiple
                  isLoading={isLoading}
                  selected={tierFilters}
                  options={getAllTiers().map((tier) => ({
                    value: tier.tier,
                    label: tier.label,
                    accent: tier.color,
                  }))}
                  onSelect={(tier) => {
                    if (tierFilters.includes(tier)) {
                      setTierFilters(tierFilters.filter((t: string) => t !== tier));
                    } else {
                      posthog.capture("song_library_action", { action: "filter_tier", tier });
                      setTierFilters([...tierFilters, tier]);
                    }
                  }}
                />

                {/* Search & Filter Bar */}
                <div className="relative z-30 py-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    <SearchInput
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onClear={() => setSearchQuery("")}
                      clearLabel={t("add_modal.clear")}
                      placeholder={t("view.search_library")}
                      aria-label={t("view.search_library")}
                      autoComplete="off"
                      containerClassName="md:w-96"
                    />

                    <div className="flex items-center gap-2">
                      <Button
                        variant="subtle"
                        size="lg"
                        onClick={() => setIsFilterSheetOpen(true)}
                        className="w-full sm:w-auto"
                      >
                        <SlidersHorizontal />
                        {t("filter_sheet.title")}
                        {activeFilterCount > 0 && (
                          <span className="tabular-nums text-zinc-400">
                            {activeFilterCount}
                          </span>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <FilterSheet 
                  isOpen={isFilterSheetOpen}
                  onClose={() => setIsFilterSheetOpen(false)}
                  difficultyFilter={difficultyFilter}
                  tierFilters={tierFilters}
                  genreFilters={genreFilters}
                  sortBy={sortBy}
                  sortDirection={sortDirection}
                  availableGenres={availableGenres}
                  onApply={applyFilters}
                  onClearFilters={handleResetFilters}
                  hasFilters={hasFilters}
                />

                {/* Grid Content */}
                <SongsGrid
                  songs={filteredSongs}
                  isLoading={isLoading}
                  currentPage={page}
                  hasMore={hasMore}
                  onPageChange={handlePageChange}
                  onAddSong={() => openAddSongs(searchQuery.trim())}
                  hasFilters={tierFilters.length > 0 || genreFilters.length > 0}
                  onStatusChange={refreshSongs}
                  onPractice={(song) => setPracticeTarget(song)}
                  onOpenDetails={(song) => setDetailsTarget(song)}
                  userSongs={userSongs}
                  updateUserSongsCache={updateUserSongsCache}
                  progressMap={progressMap}
                  onPartsChange={setSongParts}
                />
              </div>
            )}
          </main>
        </div>
        <DragOverlay dropAnimation={{
          sideEffects: defaultDropAnimationSideEffects({
            styles: {
              active: {
                opacity: "0.5",
              },
            },
          }),
        }}>
          {activeId && activeSong && (
            <div className="w-[280px] cursor-grabbing">
               <div className="flex items-center gap-3 rounded-xl border border-cyan-500/30 bg-zinc-900/90 p-3 shadow-2xl backdrop-blur-xl">
                 <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-zinc-800 flex items-center justify-center overflow-hidden">
                   {activeSong.coverUrl ? (
                     <img src={activeSong.coverUrl} alt="" className="h-full w-full object-cover" />
                   ) : (
                     <Music className="h-5 w-5 text-zinc-600" />
                   )}
                 </div>
                 <div className="flex-1 min-w-0">
                   <p className="truncate text-xs font-bold text-white">{activeSong.title}</p>
                   <p className="truncate text-[11px] text-zinc-500">{activeSong.artist}</p>
                 </div>
               </div>
            </div>
          )}
        </DragOverlay>
        </DndContext>
      </div>

      <AddSongModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialQuery={addSongQuery}
      />

      {practiceTarget && userAuth && (
        <SongPracticePickerModal
          song={practiceTarget}
          userId={userAuth}
          progress={progressMap[practiceTarget.id] ?? null}
          onAttachGpFile={attachGpFile}
          onDetachGpFile={detachGpFile}
          onClose={() => setPracticeTarget(null)}
        />
      )}
    </>
  );
};

export default SongsView;
