import { useQueryClient } from "@tanstack/react-query";
import { Button, PRESSABLE_KEY } from "assets/components/ui/button";
import { Textarea } from "assets/components/ui/textarea";
import { 
  Tooltip, 
  TooltipContent, 
  TooltipProvider, 
  TooltipTrigger 
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { Segment, SegmentGroup } from "components/SegmentedControl/SegmentedControl";
import Avatar from "components/UI/Avatar/Avatar";
import { SongRecordingsSection } from "feature/recordings/components/SongRecordingsSection";
import { ArrangementStrip } from "feature/songs/components/Arrangements/ArrangementStrip";
import { SongPartMarks } from "feature/songs/components/SongPartMarks/SongPartMarks";
import { MasteryBadge } from "feature/songs/components/SongSections/MasteryBadge";
import { SongTuningButton } from "feature/songs/components/SongTuning/SongTuningButton";
import { STATUS_CONFIG } from "feature/songs/constants/statusConfig";
import { useVerifiedSongSectionMaps } from "feature/songs/hooks/useVerifiedSongSectionMaps";
import { getUserSongMeta, saveUserSongMeta } from "feature/songs/services/songSections.service";
import type { Song, SongArrangement, SongPart } from "feature/songs/types/songs.type";
import type { MasteryLevel,SongSection } from "feature/songs/types/songSection.type";
import { MASTERY_LABELS } from "feature/songs/types/songSection.type";
import {
  ARRANGEMENT_META,
  getSectionMastery,
  getSectionsMasteryPct,
  setSectionMastery,
} from "feature/songs/utils/arrangements.utils";
import { getSongTier } from "feature/songs/utils/getSongTier";
import { SONG_COVER_STYLE, songCoverLayoutId } from "feature/songs/utils/songCoverLayout";
import { selectUserAuth } from "feature/user/store/userSlice";
import { rateSong } from "feature/user/store/userSlice.asyncThunk";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import { collection, documentId, getDocs, query, where } from "firebase/firestore";
import { motion } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import { readableText } from "lib/colorTheme/colorTheme";
import { useIntlLocale } from "lib/i18n/dateLocale";
import { transitions } from "lib/motion/motion";
import { useSharedElement } from "lib/motion/useSharedElement";
import type { LucideIcon } from "lucide-react";
import {
  Check,
  FileText,
  ListMusic,
  MessageSquare,
  Music,
  Play,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
  Users} from "lucide-react";
import { useRouter } from "next/router";
import type { ReactNode } from "react";
import { useEffect, useMemo,useState } from "react";
import { useAppDispatch, useAppSelector } from "store/hooks";
import { db } from "utils/firebase/client/firebase.utils";

import { TierBadge } from "../SongsGrid/TierBadge";
import { SpotifyPlayer } from "../SpotifyPlayer";

/** How many raters the difficulty card shows; the rest are a "+N". */
const MAX_RATERS_SHOWN = 15;

interface SongDetailViewProps {
  song: Song;
  progress: any; 
  status: any; 
  onPractice: (song: Song) => void;
  onRemove: (songId: string) => void;
  onStatusChange: (songId: string, status: any, title: string, artist: string) => void;
  /** `arrangement` set = the marks of that arrangement; unset = the song-level marks. */
  onPartsChange?: (songId: string, parts: SongPart[], arrangement?: SongArrangement | null) => void;
  /** The player's own tuning for the song (null = the song's shared one). Without it the tuning row is hidden. */
  onTuningChange?: (songId: string, tuningId: string | null, options?: { saved?: boolean }) => Promise<void>;
  onBack?: () => void;
  /** Text on the back button. Defaults to the library context. */
  backLabel?: string;
  /** Show the back button on desktop too (used when the detail is nested, e.g. inside a playlist). */
  showBackOnDesktop?: boolean;
}

const StarRatingDisplay = ({ rating, color, size = 12, onRate }: { rating: number; color: string; size?: number; onRate?: (rating: number) => void }) => {
  const [hoverRating, setHoverRating] = useState<number | null>(null);

  return (
    <div className="flex items-center" onMouseLeave={() => setHoverRating(null)}>
      {[...Array(10)].map((_, i) => {
        const starValue = i + 1;
        const isActive = hoverRating !== null ? starValue <= hoverRating : starValue <= Math.round(rating);
        const star = (
          <Star
            size={size}
            className={cn(
              "transition-colors",
              isActive ? "opacity-100 fill-current" : "opacity-20 text-zinc-600"
            )}
            style={isActive ? { color } : {}}
          />
        );

        if (!onRate) return <span key={i} className="flex flex-1 justify-center">{star}</span>;
        return (
          <button
            key={i}
            type="button"
            aria-label={`${starValue}/10`}
            onClick={() => onRate(starValue)}
            onMouseEnter={() => setHoverRating(starValue)}
            className="flex flex-1 items-center justify-center rounded py-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring active:opacity-70"
          >
            {star}
          </button>
        );
      })}
    </div>
  );
};

const InfoRow = ({ label, value, icon: Icon }: { label: string; value: ReactNode; icon: LucideIcon }) => (
  <div className="flex items-center justify-between gap-4 py-1.5">
    <div className="flex min-w-0 items-center gap-3">
       <Icon className="h-4 w-4 shrink-0 text-zinc-500" />
       <span className="text-sm text-zinc-400">{label}</span>
    </div>
    <span className="max-w-[160px] truncate text-right text-sm font-semibold tabular-nums text-zinc-100">{value}</span>
  </div>
);

/** One header for every card on this page: grey icon, light label, optional right side. */
const CardHeader = ({ icon: Icon, title, children }: { icon: LucideIcon; title: ReactNode; children?: ReactNode }) => (
  <div className="flex items-center justify-between gap-3">
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4 text-zinc-500" />
      <span className="text-sm font-semibold text-zinc-200">{title}</span>
    </div>
    {children}
  </div>
);

export const SongDetailView = ({ song, progress, status, onPractice, onRemove, onStatusChange, onPartsChange, onTuningChange, onBack, backLabel, showBackOnDesktop = false }: SongDetailViewProps) => {
  const { t } = useTranslation("songs");
  const intlLocale = useIntlLocale();
  const { layoutDependency, runAfterSnapshot } = useSharedElement();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const userAuth = useAppSelector(selectUserAuth);
  const { bySongId: verifiedSectionMaps } = useVerifiedSongSectionMaps();
  const communityMap = verifiedSectionMaps.get(song.id);
  const [isRating, setIsRating] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [sections, setSections] = useState<SongSection[]>([]);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [raterProfiles, setRaterProfiles] = useState<Record<string, { displayName: string; avatar: string; lvl: number }>>({});
  
  const [optimisticPick, setOptimisticPick] = useState<{ songId: string; rating: number } | null>(null);
  // Keyed by song so switching songs falls back to the whole-song view
  // without a reset effect.
  const [arrangementPick, setArrangementPick] = useState<{
    songId: string;
    arrangement: SongArrangement | null;
  } | null>(null);
  const selectedArrangement =
    arrangementPick?.songId === song.id ? arrangementPick.arrangement : null;
  const arrangementParts = selectedArrangement
    ? progress?.arrangements?.[selectedArrangement]?.parts
    : progress?.parts;
  const selectedParts = useMemo<SongPart[]>(() => arrangementParts ?? [], [arrangementParts]);

  const avgDifficulty = song.avgDifficulty || 0;
  const persistedRating = song.difficulties?.find(d => d.userId === userAuth)?.rating;
  // Show the optimistic value immediately, fall back to what the store has persisted.
  // Keyed by song, so the previous song's rating never lingers in the box.
  const optimisticRating =
    optimisticPick?.songId === song.id ? optimisticPick.rating : null;
  const userRating = optimisticRating ?? persistedRating;
  const tier = getSongTier(song.tier || avgDifficulty);
  const setOptimisticRating = (rating: number | null) =>
    setOptimisticPick(rating === null ? null : { songId: song.id, rating });

  const handleRate = async (rating: number) => {
    if (!userAuth || !song.id || isRating) return;
    const isNewRating = !persistedRating;
    setIsRating(true);
    setOptimisticRating(rating);
    try {
      await dispatch(rateSong({
        songId: song.id,
        rating,
        title: song.title,
        artist: song.artist,
        tier: tier.tier
      }));
      if (isNewRating) {
        dispatch(updateQuestProgress({ type: 'rate_song' }));
        dispatch(updateQuestProgress({ type: 'rate_multiple_songs' }));
      }
      // Drop the cached song lists so re-opening this song shows the fresh rating
      // instead of a stale snapshot (react-query caches songs for 5 min).
      queryClient.invalidateQueries({ queryKey: ["songs"] });
      queryClient.invalidateQueries({ queryKey: ["user-songs"] });
    } catch (error) {
      console.error("Error rating song:", error);
      setOptimisticRating(null); // rollback on failure
    } finally {
      setIsRating(false);
    }
  };

  useEffect(() => {
    if (userAuth && song.id) {
      getUserSongMeta(userAuth, song.id).then(meta => {
        setSections(meta.sections || []);
        setNotes(meta.notes || "");
      });
    }
  }, [userAuth, song.id]);

  useEffect(() => {
    if (!userAuth || !song.id) return;
    
    const timeout = setTimeout(async () => {
      setIsSaving(true);
      try {
        await saveUserSongMeta(userAuth, song.id, {
          notes,
          sections,
        });
      } finally {
        setIsSaving(false);
      }
    }, 1500);

    return () => clearTimeout(timeout);
  }, [notes, sections, userAuth, song.id]);

  useEffect(() => {
    const fetchRaterProfiles = async () => {
      const raters = song.difficulties?.map(d => d.userId) || [];
      if (raters.length === 0) return;

      try {
        const uniqueRaters = Array.from(new Set(raters)).slice(0, MAX_RATERS_SHOWN);
        const usersRef = collection(db, "users");
        const q = query(usersRef, where(documentId(), "in", uniqueRaters));
        const snapshot = await getDocs(q);
        
        const profiles: Record<string, any> = {};
        snapshot.docs.forEach(d => {
          const data = d.data();
          profiles[d.id] = {
            displayName: data.displayName || "Musician",
            avatar: data.avatar || "",
            lvl: data.lvl || 0
          };
        });
        setRaterProfiles(profiles);
      } catch (error) {
        console.error("Error fetching rater profiles:", error);
      }
    };

    fetchRaterProfiles();
  }, [song.difficulties]);

  const masteryData = useMemo(() => {
    if (!sections || sections.length === 0) return null;
    const levels = sections.map((s) => getSectionMastery(s, selectedArrangement));
    const totalSections = sections.length;
    const masteredCount = levels.filter((level) => level === 3).length;
    const counts = ([0, 1, 2, 3] as MasteryLevel[]).map(level => ({
      level,
      name: MASTERY_LABELS[level],
      value: levels.filter((l) => l === level).length
    })).filter(c => c.value > 0);

    const progressPct = getSectionsMasteryPct(sections, selectedArrangement) ?? 0;

    return { counts, progressPct, totalSections, masteredCount };
  }, [sections, selectedArrangement]);

  const handleSectionMasteryChange = (id: string, mastery: MasteryLevel) => {
    setSections((prev) =>
      prev.map((s) => (s.id === id ? setSectionMastery(s, selectedArrangement, mastery) : s))
    );
  };

  // Auto-mark the coarse "can play" flags once section mastery implies them:
  // any mastered section counts as a riff/fragment, a mastered section named
  // "solo" covers the solo mark, and mastering every section covers the whole song.
  // Scoped to the arrangement on screen — mastering the lead's solo marks the lead.
  useEffect(() => {
    if (!onPartsChange || !status || sections.length === 0) return;
    const isMastered = (s: SongSection) => getSectionMastery(s, selectedArrangement) === 3;
    const impliedParts = new Set<SongPart>(selectedParts);

    if (sections.some(isMastered)) impliedParts.add("riff");
    if (sections.some((s) => isMastered(s) && s.name.toLowerCase().includes("solo"))) {
      impliedParts.add("solo");
    }
    if (sections.every(isMastered)) impliedParts.add("wholeSong");

    if (impliedParts.size > selectedParts.length) {
      onPartsChange(song.id, Array.from(impliedParts), selectedArrangement);
    }
  }, [sections, selectedParts, selectedArrangement, onPartsChange, status, song.id]);

  const practice = selectedArrangement ? progress?.arrangements?.[selectedArrangement] : progress;
  const practiceMs = practice?.totalPracticeMs ?? 0;
  const stats = [
    {
      label: t("board.play_time"),
      value: `${Math.floor(practiceMs / 3600000)}h ${Math.floor((practiceMs % 3600000) / 60000)} min`,
    },
    { label: t("board.sessions"), value: practice?.sessionCount ?? 0 },
    {
      label: t("detail.last_practiced"),
      value: practice?.lastPracticedAt
        ? practice.lastPracticedAt.toLocaleDateString(intlLocale)
        : t("detail.never"),
    },
    { label: t("detail.mastery_progress"), value: `${masteryData?.progressPct ?? 0}%` },
    { label: t("detail.total_sections"), value: sections.length },
  ];

  return (
    <div className="relative w-full flex flex-col">
      {/* Header Section: what the song is and what to do with it */}
      <div className="relative shrink-0 overflow-hidden bg-zinc-900/50">
         <div className="absolute inset-0 overflow-hidden">
            {song.coverUrl && (
              <img src={song.coverUrl} alt="" className="w-full h-full object-cover blur-xl opacity-30" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/80 to-transparent" />
         </div>

         <div className="relative flex flex-col gap-6 px-4 pb-6 pt-4 md:px-6 lg:px-8 lg:pb-8">
            <div className="flex items-center justify-between gap-3">
               {/* Back button — mobile always; desktop only when nested (e.g. inside a playlist) */}
               {onBack && (
                 <div className={cn(!showBackOnDesktop && "xl:hidden")}>
                    <BackLink
                      label={backLabel ?? t("detail.back_to_library")}
                      onClick={() => runAfterSnapshot(onBack)}
                    />
                 </div>
               )}

               <Button
                 onClick={() => setShowRemoveConfirm(true)}
                 variant="ghost"
                 size="icon"
                 aria-label={t("detail.remove_title")}
                 className="ml-auto bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-rose-400"
               >
                 <Trash2 />
               </Button>

               <ConfirmDialog
                 open={showRemoveConfirm}
                 onOpenChange={setShowRemoveConfirm}
                 title={t("detail.remove_title")}
                 description={t("detail.remove_body")}
                 cancelLabel={t("cancel")}
                 confirmLabel={t("sortable.remove")}
                 onConfirm={() => {
                   setShowRemoveConfirm(false);
                   onRemove(song.id);
                 }}
                 destructive
               />
            </div>

            <div className="flex items-center gap-4 md:gap-8">
               {/* Shares its layoutId with the cover in the row/card that opened it:
                   the small cover grows into this one, and shrinks back on close. */}
               <motion.div
                 layoutId={songCoverLayoutId(song.id)}
                 layoutDependency={layoutDependency}
                 transition={transitions.move}
                 style={SONG_COVER_STYLE}
                 className="h-24 w-24 sm:h-32 sm:w-32 md:h-36 md:w-36 shrink-0 overflow-hidden shadow-2xl bg-zinc-900"
               >
                 {song.coverUrl ? (
                   <img src={song.coverUrl} alt="" className="h-full w-full object-cover" />
                 ) : (
                   <div className="h-full w-full flex items-center justify-center">
                      <Music className="h-8 w-8 sm:h-10 sm:w-10 text-zinc-700" />
                   </div>
                 )}
               </motion.div>

               <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left">
                  <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl">{song.title}</h2>
                  <p className="text-sm font-semibold text-zinc-300 sm:text-lg">
                    {song.artist}
                    {song.genres?.[0] && (
                      <span className="font-medium text-zinc-400">
                        {" · "}
                        <span className="inline-block first-letter:uppercase">{song.genres[0]}</span>
                      </span>
                    )}
                  </p>
                  {userAuth && onTuningChange && (
                    <div className="mt-2">
                      <SongTuningButton
                        song={song}
                        ownTuningId={progress?.tuningId}
                        onOwnTuningChange={(tuningId, options) => onTuningChange(song.id, tuningId, options)}
                      />
                    </div>
                  )}
               </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
               {/* Primary Action Button */}
               <Button
                 onClick={() => {
                   if (!status) {
                     onStatusChange(song.id, "wantToLearn", song.title, song.artist);
                   } else {
                     onPractice(song);
                   }
                 }}
                 size="xl"
                 className="w-full sm:w-auto"
               >
                 {status
                   ? <Play className="fill-current" />
                   : <Music />}
                 <span>{status ? t("detail.start_practice") : t("detail.add_to_board")}</span>
               </Button>

               <SegmentGroup aria-label={t("add_modal.title_status")} className="w-full sm:w-fit">
                  {(["wantToLearn", "learning", "learned"] as const).map((s) => {
                    const config = STATUS_CONFIG[s];
                    const Icon = config.icon;
                    const isActive = status === s;

                    return (
                      <Segment
                        key={s}
                        active={isActive}
                        onClick={() => onStatusChange(song.id, s, song.title, song.artist)}
                        className="grow justify-center px-2 sm:grow-0 sm:px-3">
                        <Icon size={16} className={cn("shrink-0", isActive && config.color)} />
                        {t(`add_modal.status.${s}.label`)}
                      </Segment>
                    );
                  })}
               </SegmentGroup>

               {/* Spotify preview */}
               {song.spotifyId && (
                 <div className="min-w-0 grow basis-72 xl:ml-auto xl:max-w-[400px]">
                    <SpotifyPlayer trackId={song.spotifyId} height={80} />
                 </div>
               )}
            </div>
         </div>
      </div>

      {/* Content Section: the player's own work on the left, the song and notes on the right */}
      <div className="grid grid-cols-1 items-start gap-6 p-4 md:p-6 lg:p-8 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
         <div className="flex min-w-0 flex-col gap-6">
            {/* The arrangement tabs sit on the panel they scope: one block, so
                picking a tab visibly changes what is right under it. */}
            <div>
               {status && (
                 <ArrangementStrip
                   progress={progress}
                   selected={selectedArrangement}
                   onSelect={(arrangement) => setArrangementPick({ songId: song.id, arrangement })}
                   panelId="song-progress-panel"
                 />
               )}

               <div
                 id="song-progress-panel"
                 role={status ? "tabpanel" : undefined}
                 aria-label={t("your_progress")}
                 className={cn(
                   "flex flex-col gap-8 bg-zinc-800/40 p-4 sm:p-6",
                   status ? "rounded-b-lg" : "rounded-lg"
                 )}
               >
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
                     {stats.map((stat) => (
                       <div key={stat.label} className="flex min-w-0 flex-col gap-1">
                          <dt className="hyphens-auto text-xs text-zinc-400">{stat.label}</dt>
                          <dd className="mt-auto whitespace-nowrap text-xl font-bold tabular-nums text-zinc-100">{stat.value}</dd>
                       </div>
                     ))}
                  </dl>

                  <div className="flex w-full flex-col gap-5">
                     <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                           <span className="text-sm font-semibold text-zinc-200">
                              {selectedArrangement
                                ? t("detail.arrangement_mastery", {
                                    arrangement: t(
                                      `arrangements.${selectedArrangement}.label`,
                                      ARRANGEMENT_META[selectedArrangement].label,
                                    ),
                                  })
                                : t("detail.song_mastery")}
                           </span>
                           <p className="text-xs tabular-nums text-zinc-400">
                              {masteryData
                                ? t("detail.sections_progress", {
                                    done: masteryData.masteredCount,
                                    total: masteryData.totalSections,
                                    pct: masteryData.progressPct,
                                  })
                                : t("detail.map_to_track")}
                           </p>
                        </div>
                        {status && (
                          <SongPartMarks
                             parts={selectedParts}
                             onChange={
                               onPartsChange
                                 ? (parts) => onPartsChange(song.id, parts, selectedArrangement)
                                 : undefined
                             }
                             size="lg"
                          />
                        )}
                     </div>

                     {!masteryData && (
                       // Phones keep one level of cards, so the plate only shows from sm up.
                       <div className="flex flex-col gap-5 rounded-lg sm:flex-row sm:items-center sm:justify-between sm:bg-zinc-900/60 sm:p-6">
                          <div className="flex min-w-0 flex-col gap-1.5">
                             <p className="text-base font-bold text-white">{t("detail.unlock_sections")}</p>
                             <p className="max-w-md text-sm leading-relaxed text-zinc-400">
                                {t("detail.unlock_sections_body")}
                             </p>
                             {communityMap && (
                               <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-cyan-300">
                                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  {t("detail.community_mapped", { count: communityMap.contributorCount })}
                               </p>
                             )}
                          </div>

                          <Button
                             onClick={() => router.push(`/timer/song/${song.id}`)}
                             size="lg"
                             className="shrink-0"
                          >
                             <ListMusic />
                             {t("detail.map_song")}
                          </Button>
                       </div>
                     )}

                     {masteryData && (
                       <>
                          <div
                             role="progressbar"
                             aria-label={t("detail.mastery_progress")}
                             aria-valuenow={masteryData.progressPct}
                             aria-valuemin={0}
                             aria-valuemax={100}
                             className="h-3 overflow-hidden rounded-full bg-zinc-800"
                          >
                             {masteryData.progressPct > 0 && (
                               <div
                                  className="relative h-full min-w-3 rounded-full bg-emerald-500 transition-[width] duration-slow"
                                  style={{ width: `${masteryData.progressPct}%` }}
                               >
                                  <div className="light-hide absolute inset-x-1.5 top-[3px] h-[3px] rounded-full bg-white/30" />
                               </div>
                             )}
                          </div>

                          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                             {sections
                               .slice()
                               .sort((a, b) => a.startTime - b.startTime)
                               .map((s) => (
                                 <div
                                   key={s.id}
                                   className={cn(
                                     "flex min-w-0 items-center gap-3 rounded-lg px-4 py-3 transition-colors",
                                     getSectionMastery(s, selectedArrangement) === 3 ? "bg-green-500/[0.07]" : "bg-zinc-900/60"
                                   )}
                                 >
                                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                                    <span className="flex-1 truncate text-sm font-semibold text-zinc-200">{s.name}</span>
                                    <MasteryBadge
                                       mastery={getSectionMastery(s, selectedArrangement)}
                                       onChange={(m) => handleSectionMasteryChange(s.id, m)}
                                    />
                                 </div>
                               ))}
                          </div>

                          <button
                             type="button"
                             onClick={() => router.push(`/timer/song/${song.id}`)}
                             className={cn(PRESSABLE_KEY, "flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-800 py-3 text-sm font-semibold text-zinc-300 transition-colors hover:bg-zinc-700")}
                          >
                             <Plus className="h-4 w-4" />
                             {t("detail.add_section")}
                          </button>
                       </>
                     )}
                  </div>
               </div>
            </div>

            {/* Recordings for this song */}
            <SongRecordingsSection songId={song.id} songTitle={song.title} songArtist={song.artist} />
         </div>

         <div className="grid min-w-0 grid-cols-1 items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
            {/* Difficulty: the community's rating and the player's own, on one scale */}
            <div className="flex min-w-0 flex-col gap-6 rounded-lg bg-zinc-800/40 p-4 sm:p-6">
               <CardHeader icon={Star} title={t("difficulty")}>
                  {isRating ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                       <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-500" />
                       {t("detail.saving")}
                    </span>
                  ) : userRating !== undefined ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                       <Check size={12} strokeWidth={3} />
                       {t("detail.rated")}
                    </span>
                  ) : null}
               </CardHeader>

               <div className="flex items-center gap-5">
                  <TierBadge song={song} className="h-16 w-16 sm:h-20 sm:w-20" />

                  <div className="flex min-w-0 flex-1 flex-col gap-4">
                     <div className="flex flex-col gap-2">
                        <div className="flex items-end justify-between gap-3">
                           <span className="text-sm text-zinc-400">{t("detail.avg_difficulty")}</span>
                           <span className="text-2xl font-extrabold leading-none tabular-nums text-white">{avgDifficulty.toFixed(1)}</span>
                        </div>
                        <StarRatingDisplay rating={avgDifficulty} color={tier.color} size={17} />
                     </div>

                     <TooltipProvider>
                        <Tooltip>
                           <div className="flex flex-col gap-0.5">
                              <div className="flex items-end justify-between gap-3">
                                 <span className="text-sm text-zinc-400">{t("detail.my_rating")}</span>
                                 <span className={cn(
                                    "text-2xl font-extrabold leading-none tabular-nums",
                                    userRating !== undefined ? "text-white" : "text-zinc-600"
                                 )}>
                                    {userRating !== undefined ? userRating : "--"}
                                 </span>
                              </div>
                              <TooltipTrigger asChild>
                                 <div>
                                    <StarRatingDisplay
                                       rating={userRating || 0}
                                       color={userRating !== undefined ? getSongTier(userRating).color : "#52525b"}
                                       size={17}
                                       onRate={handleRate}
                                    />
                                 </div>
                              </TooltipTrigger>
                           </div>
                           <TooltipContent>
                              {userRating !== undefined
                                 ? t("detail.rated_tooltip", { rating: userRating })
                                 : t("detail.rate_tooltip")}
                           </TooltipContent>
                        </Tooltip>
                     </TooltipProvider>
                  </div>
               </div>

               <div className="flex flex-wrap gap-3">
                  {song.difficulties && song.difficulties.length > 0 ? (
                    song.difficulties.slice(0, MAX_RATERS_SHOWN).map((diff, i) => {
                      const profile = raterProfiles[diff.userId];
                      const raterTier = getSongTier(diff.rating);

                      return (
                        <div key={diff.userId || i} className="relative group/avatar hover:z-20">
                           <TooltipProvider>
                             <Tooltip>
                               <TooltipTrigger asChild>
                                 <div className="relative">
                                    <Avatar
                                      name={profile?.displayName || t("detail.musician")}
                                      avatarURL={profile?.avatar}
                                      size="sm"
                                    />
                                    <div
                                      className="absolute -bottom-1.5 -right-1.5 z-20 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] font-bold shadow-lg ring-2 ring-zinc-900"
                                      style={{ backgroundColor: raterTier.color, color: "#09090b" }}
                                    >
                                      {diff.rating}
                                    </div>
                                 </div>
                               </TooltipTrigger>
                               <TooltipContent className="tooltip-ink p-3">
                                 <div className="space-y-1">
                                    <p className="text-xs font-black">{profile?.displayName || t("detail.unknown_musician")}</p>
                                    <p className="text-xs text-black/60">{t("detail.rating_label")} <span className="font-bold" style={{ color: readableText(raterTier.color) }}>{diff.rating}/10</span></p>
                                    <p className="text-xs text-black/60">{t("detail.tier_label")} <span className="font-bold" style={{ color: readableText(raterTier.color) }}>{raterTier.label}</span></p>
                                 </div>
                               </TooltipContent>
                             </Tooltip>
                           </TooltipProvider>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-sm text-zinc-500">{t("detail.no_ratings")}</p>
                  )}
                  {song.difficulties && song.difficulties.length > MAX_RATERS_SHOWN && (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-semibold text-zinc-400">
                      +{song.difficulties.length - MAX_RATERS_SHOWN}
                    </div>
                  )}
               </div>

               <InfoRow label={t("detail.practicing_users")} value={song.practicingUsers?.length || 0} icon={Users} />
            </div>

            {/* Practice notes and the attached tab file */}
            <div className="flex min-w-0 flex-col gap-4 rounded-lg bg-zinc-800/40 p-4 sm:p-6">
               <CardHeader icon={MessageSquare} title={t("detail.practice_notes")}>
                  <div className="flex items-center gap-3">
                     {isSaving && (
                        <div className="flex animate-pulse items-center gap-1.5">
                           <Save size={12} className="text-zinc-500" />
                           <span className="text-xs text-zinc-500">{t("detail.saving")}</span>
                        </div>
                     )}
                     <span className={cn(
                       "whitespace-nowrap text-xs tabular-nums",
                       notes.length > 450 ? "text-amber-500" : "text-zinc-500"
                     )}>
                       {notes.length} / 500
                     </span>
                  </div>
               </CardHeader>

               <Textarea
                  value={notes}
                  onChange={(e) => {
                    if (e.target.value.length <= 500) {
                       setNotes(e.target.value);
                    }
                  }}
                  aria-label={t("detail.practice_notes")}
                  placeholder={t("detail.notes_placeholder")}
                  className="min-h-[140px] resize-none p-4 leading-relaxed"
               />

               <InfoRow label={t("detail.attached_file")} value={progress?.gpFileName || t("detail.none")} icon={FileText} />
            </div>
         </div>
      </div>
    </div>
  );
};
