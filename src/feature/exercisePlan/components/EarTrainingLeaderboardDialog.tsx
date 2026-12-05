import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "assets/components/ui/dialog";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import Avatar from "components/UI/Avatar";
import { RankRow } from "feature/leadboard/components/RankRow";
import {
  placeKeyClass,
  PODIUM_LIGHT,
  rankAccentText,
  rankCardClass,
} from "feature/leadboard/components/rankRowStyles";
import { getExerciseRankNeighbors } from "feature/leadboard/services/getExerciseRankNeighbors";
import { formatLogTime } from "feature/logs/utils/formatLogTime";
import { selectUserAuth, selectUserAvatar, selectUserName } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import { Trophy } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAppSelector } from "store/hooks";

import { EXERCISE_BOARD_CACHE_MS, useExerciseStanding } from "../hooks/useExerciseStanding";
import {
  getExerciseLeaderboardCount,
  getExerciseLeaderboardPage,
  type LeaderboardEntry,
} from "../services/bpmProgressService";
import {
  EXERCISE_LEADERBOARD_PAGE_SIZE,
  EXERCISE_LEADERBOARD_SIZE,
} from "../utils/exerciseLeaderboard";

interface EarTrainingLeaderboardDialogProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseId: string;
  exerciseTitle: string;
  /** Opened from inside the practice session, a full-screen layer far above the app. */
  aboveSession?: boolean;
}

/** One player next to the viewer, as the sticky row lists them when it opens up. */
interface NearbyPlayer {
  key: string;
  rank: number;
  nick: string;
  avatarUrl?: string;
  profileId?: string;
  score: number;
  bpm?: number;
}

const formatScore = (score: number) => score.toLocaleString();

/** Podium order on screen: second, first, third. */
const PODIUM_ORDER = [1, 0, 2] as const;

const NearbyRow = ({ player, tempo }: { player: NearbyPlayer; tempo?: string }) => (
  <RankRow
    place={player.rank}
    nick={player.nick}
    avatarUrl={player.avatarUrl}
    profileId={player.profileId}
    isCurrentUser={false}
    score={<span className='inline-block min-w-[4.5rem] text-right'>{formatScore(player.score)}</span>}
    scoreLabel={tempo}
    podium={false}
    density='compact'
  />
);

interface PodiumCardProps {
  place: number;
  nick: string;
  avatarUrl?: string;
  profileId: string;
  isCurrentUser: boolean;
  score: ReactNode;
  label?: string;
}

/** One of the top three, standing on the podium: the winner's card is the tallest. */
const PodiumCard = ({ place, nick, avatarUrl, profileId, isCurrentUser, score, label }: PodiumCardProps) => {
  const isFirst = place === 1;
  return (
    <li
      data-current-user={isCurrentUser || undefined}
      className={cn(
        "glass-card light-tint relative flex min-w-0 flex-col items-center gap-2 overflow-hidden rounded-xl bg-gradient-to-b to-transparent px-2 text-center",
        isCurrentUser ? "from-cyan-400/15" : PODIUM_LIGHT[place],
        isFirst ? "pb-5 pt-6" : place === 2 ? "pb-4 pt-5" : "pb-3 pt-4",
      )}>
      <span translate='no' className={cn(placeKeyClass(place, isCurrentUser), isFirst ? "h-8 w-9 text-2xl" : "h-7 w-8 text-xl")}>
        {place}
      </span>
      <Link href={`/user/${profileId}`} className='flex min-w-0 max-w-full flex-col items-center gap-2'>
        <Avatar avatarURL={avatarUrl || undefined} name={nick} size={isFirst ? "lg" : "md"} />
        <span
          translate='no'
          className={cn("max-w-full truncate text-sm font-bold tracking-tight", isCurrentUser ? "text-cyan-300" : "text-white")}>
          {nick}
        </span>
      </Link>
      <span
        className={cn(
          "pt-1 font-teko font-semibold tabular-nums leading-none",
          isFirst ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl",
          rankAccentText(place, isCurrentUser),
        )}>
        {score}
      </span>
      {label && <span className='text-xs font-medium tabular-nums text-zinc-500'>{label}</span>}
    </li>
  );
};

export const EarTrainingLeaderboardDialog = ({
  isOpen,
  onClose,
  exerciseId,
  exerciseTitle,
  aboveSession = false,
}: EarTrainingLeaderboardDialogProps) => {
  const { t } = useTranslation(["plans", "feed"]);
  const dateLocale = useDateFnsLocale();
  const userAuth = useAppSelector(selectUserAuth);
  const userName = useAppSelector(selectUserName);
  const userAvatar = useAppSelector(selectUserAvatar);
  const enabled = isOpen && !!exerciseId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [ownRowVisible, setOwnRowVisible] = useState(false);
  const [showNearby, setShowNearby] = useState(false);

  // The top 100 at most, a page at a time: most players only look at the top.
  const board = useInfiniteQuery({
    queryKey: ["exerciseLeaderboard", exerciseId],
    queryFn: ({ pageParam }) =>
      getExerciseLeaderboardPage(exerciseId, EXERCISE_LEADERBOARD_PAGE_SIZE, pageParam),
    initialPageParam: null as Awaited<ReturnType<typeof getExerciseLeaderboardPage>>["cursor"],
    getNextPageParam: (lastPage, pages) =>
      lastPage.cursor &&
      lastPage.entries.length === EXERCISE_LEADERBOARD_PAGE_SIZE &&
      pages.length * EXERCISE_LEADERBOARD_PAGE_SIZE < EXERCISE_LEADERBOARD_SIZE
        ? lastPage.cursor
        : undefined,
    enabled,
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });

  const { data: playerCount } = useQuery({
    queryKey: ["exerciseLeaderboardCount", exerciseId],
    queryFn: () => getExerciseLeaderboardCount(exerciseId),
    enabled,
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });

  const entries = board.data?.pages.flatMap((page) => page.entries) ?? [];
  const players = playerCount ?? entries.length;
  const isCut = !board.hasNextPage && players > entries.length;

  // The viewer's own place. In the rows read so far it costs nothing; past them,
  // their entry and a count (shared with the session's trophy key), then the
  // players right around them for the gap to chase.
  const ownIndex = userAuth ? entries.findIndex((entry) => entry.userId === userAuth) : -1;
  const inList = ownIndex >= 0;
  const { data: standing } = useExerciseStanding(exerciseId, enabled && !board.isPending && !inList);
  const { data: neighbors } = useQuery({
    queryKey: ["exerciseLeaderboardNeighbors", exerciseId, standing?.score, userAuth],
    queryFn: () => getExerciseRankNeighbors(exerciseId, standing!.score, userAuth!),
    enabled: enabled && !inList && !!standing,
    staleTime: EXERCISE_BOARD_CACHE_MS,
    gcTime: EXERCISE_BOARD_CACHE_MS,
  });

  const own = inList
    ? {
        rank: ownIndex + 1,
        score: entries[ownIndex].score,
        bpm: entries[ownIndex].bpm,
        above: ownIndex > 0 ? { rank: ownIndex, score: entries[ownIndex - 1].score } : null,
      }
    : standing
      ? {
          rank: neighbors?.rank ?? standing.rank,
          score: standing.score,
          bpm: standing.bpm,
          above: neighbors?.above[neighbors.above.length - 1] ?? null,
        }
      : null;
  const gap = own?.above ? own.above.score - own.score : 0;

  // The sticky row stands in for the player's own row while that row is out of view.
  useEffect(() => {
    const root = scrollRef.current;
    const row = inList ? root?.querySelector("[data-current-user]") : null;
    // No row in view to watch: the sticky row shows whenever the player is past the list.
    if (!root || !row) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setOwnRowVisible(entry.isIntersecting),
      { root, threshold: 0.6 },
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, [inList, ownIndex, entries.length, isOpen]);

  const onOwnRowClick = () => {
    if (inList) {
      scrollRef.current
        ?.querySelector("[data-current-user]")
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      setShowNearby((open) => !open);
    }
  };

  const playedAgo = (entry: LeaderboardEntry) => {
    const date = entry.updatedAt?.toDate?.();
    return date
      ? formatLogTime(date, new Date(), { locale: dateLocale, justNow: t("feed:just_now"), short: true })
      : "—";
  };

  const tempoOf = (bpm?: number) => (bpm != null ? `${bpm} BPM` : undefined);

  const hasPodium = entries.length >= 3;
  const listed = hasPodium ? entries.slice(3) : entries;
  const firstListedPlace = hasPodium ? 4 : 1;
  const nearbyAbove: NearbyPlayer[] = (neighbors?.above ?? []).map((n) => ({
    key: n.userId, rank: n.rank, nick: n.displayName, avatarUrl: n.avatar, profileId: n.userId, score: n.score, bpm: n.bpm,
  }));
  const nearbyBelow: NearbyPlayer[] = (neighbors?.below ?? []).map((n) => ({
    key: n.userId, rank: n.rank, nick: n.displayName, avatarUrl: n.avatar, profileId: n.userId, score: n.score, bpm: n.bpm,
  }));
  const showOwnRow = !!own && !board.isPending && (!inList || !ownRowVisible);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (open) return;
        setShowNearby(false);
        onClose();
      }}>
      {/* Wide and as tall as the window: room for the podium, the top ten and the
          player's own row without scrolling half the board. Above the Community
          drawer (z-110) — the activity feed opens this from inside it — and, from
          a session, above the session layer. */}
      <DialogContent
        overlayClassName={aboveSession ? "z-[99999998]" : "z-[120]"}
        className={cn(
          "flex flex-col gap-0 overflow-hidden bg-zinc-950 p-0 short:p-0 sm:p-0",
          "h-[94dvh] max-h-[94dvh] sm:h-[calc(100dvh-3rem)] sm:max-h-[calc(100dvh-3rem)] sm:max-w-[880px] sm:overflow-hidden sm:short:h-[calc(100dvh-1.5rem)] sm:short:max-h-[calc(100dvh-1.5rem)]",
          aboveSession ? "z-[99999999]" : "z-[120]",
        )}>
        <div className='shrink-0 px-5 pb-5 pr-14 pt-9 sm:px-8 sm:pr-16 sm:pt-8'>
          <DialogHeader className='mb-0 text-left'>
            <div className='mb-3 flex items-center gap-3'>
              <Trophy className='h-5 w-5 text-amber-400' />
              <span className='text-xs font-medium text-zinc-400'>{t("plans:leaderboard.title")}</span>
              {players > 0 && (
                <span className='text-xs font-semibold tabular-nums text-zinc-500'>
                  · {players === 1 ? t("plans:leaderboard.player_one") : t("plans:leaderboard.players", { count: players })}
                </span>
              )}
            </div>
            <DialogTitle className='text-left text-xl font-bold tracking-tight text-white sm:text-2xl'>
              {exerciseTitle}
            </DialogTitle>
          </DialogHeader>
        </div>

        <div ref={scrollRef} className='custom-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-8'>
          {board.isPending ? (
            <div className='flex flex-col gap-3'>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className='flex items-center gap-4 rounded-lg bg-zinc-900/40 p-4'>
                  <Skeleton className='h-9 w-9 rounded-full' />
                  <Skeleton className='h-10 w-10 rounded-full' />
                  <Skeleton className='h-4 flex-1' />
                  <Skeleton className='h-5 w-16' />
                </div>
              ))}
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              size='compact'
              icon={<Trophy />}
              title={t("plans:leaderboard.empty")}
              description={t("plans:leaderboard.empty_hint")}
              className='bg-transparent px-0'
            />
          ) : (
            <>
              {hasPodium && (
                <ol className='mb-6 grid grid-cols-3 items-end gap-2 sm:gap-3'>
                  {PODIUM_ORDER.map((index) => {
                    const entry = entries[index];
                    return (
                      <PodiumCard
                        key={entry.userId}
                        place={index + 1}
                        nick={entry.displayName || t("plans:custom.anonymous")}
                        avatarUrl={entry.avatar}
                        profileId={entry.userId}
                        isCurrentUser={entry.userId === userAuth}
                        score={formatScore(entry.score)}
                        label={tempoOf(entry.bpm)}
                      />
                    );
                  })}
                </ol>
              )}

              {listed.length > 0 && (
                <div className='hidden items-center gap-3 px-3 pb-2 text-xs font-medium text-zinc-500 sm:flex'>
                  <span className='flex-1 pl-[96px]'>{t("plans:leaderboard.column_player")}</span>
                  <span className='w-20 text-right'>{t("plans:leaderboard.column_tempo")}</span>
                  <span className='ml-3 w-24 text-right'>{t("plans:leaderboard.column_played")}</span>
                  <span className='min-w-[4.5rem] text-right'>{t("plans:leaderboard.column_score")}</span>
                </div>
              )}

              <ol className='flex flex-col gap-2'>
                {listed.map((entry, index) => (
                  <RankRow
                    key={entry.userId}
                    place={index + firstListedPlace}
                    nick={entry.displayName || t("plans:custom.anonymous")}
                    avatarUrl={entry.avatar}
                    profileId={entry.userId}
                    isCurrentUser={entry.userId === userAuth}
                    score={<span className='inline-block min-w-[4.5rem] text-right'>{formatScore(entry.score)}</span>}
                    // On a phone the tempo sits under the score; wider, it has its own column.
                    scoreLabel={entry.bpm != null ? <span className='sm:hidden'>{tempoOf(entry.bpm)}</span> : undefined}
                    details={
                      <>
                        <span className='w-20 text-right'>{tempoOf(entry.bpm) ?? "—"}</span>
                        <span className='w-24 text-right text-zinc-500'>{playedAgo(entry)}</span>
                      </>
                    }
                    density='compact'
                  />
                ))}
              </ol>
              {board.hasNextPage && (
                <Button
                  variant='ghost'
                  size='lg'
                  className='mt-4 w-full'
                  loading={board.isFetchingNextPage}
                  onClick={() => board.fetchNextPage()}>
                  {t("plans:leaderboard.show_more")}
                </Button>
              )}
              {isCut && (
                <p className='mt-6 text-center text-sm text-zinc-500'>
                  {t("plans:leaderboard.top_only", { count: EXERCISE_LEADERBOARD_SIZE })}
                </p>
              )}
            </>
          )}
        </div>

        {showOwnRow && own && (
          <div className='shrink-0 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-3 sm:px-8 sm:pb-7'>
            {showNearby && nearbyAbove.length > 0 && (
              <ol className='mb-2 flex flex-col gap-2'>
                {nearbyAbove.map((player) => (
                  <NearbyRow key={player.key} player={player} tempo={tempoOf(player.bpm)} />
                ))}
              </ol>
            )}
            <button
              type='button'
              onClick={onOwnRowClick}
              aria-expanded={inList ? undefined : showNearby}
              className={cn(
                rankCardClass(own.rank, true),
                "block w-full text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/60",
              )}>
              <span className='relative z-10 flex items-center gap-3 px-3 py-3'>
                <span translate='no' className={cn("h-7 w-8 text-xl", placeKeyClass(own.rank, true, false))}>
                  {own.rank}
                </span>
                <Avatar avatarURL={userAvatar || undefined} name={userName || t("plans:leaderboard.you")} size='sm' />
                <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  <span className='truncate text-sm font-bold tracking-tight text-cyan-300'>
                    {t("plans:leaderboard.you")}
                  </span>
                  {gap > 0 && own.above && (
                    <span className='truncate text-xs font-medium text-zinc-400'>
                      {t("plans:leaderboard.to_place", { points: formatScore(gap), place: own.above.rank })}
                    </span>
                  )}
                </span>
                {own.bpm != null && (
                  <span className='hidden w-20 text-right text-sm tabular-nums text-zinc-400 sm:inline'>
                    {tempoOf(own.bpm)}
                  </span>
                )}
                <span className={cn("min-w-[4.5rem] pt-0.5 text-right font-teko text-2xl font-semibold tabular-nums leading-none", rankAccentText(own.rank, true))}>
                  {formatScore(own.score)}
                </span>
              </span>
            </button>
            {showNearby && nearbyBelow.length > 0 && (
              <ol className='mt-2 flex flex-col gap-2'>
                {nearbyBelow.map((player) => (
                  <NearbyRow key={player.key} player={player} tempo={tempoOf(player.bpm)} />
                ))}
              </ol>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
