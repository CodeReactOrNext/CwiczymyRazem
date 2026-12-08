import { Button, PRESSABLE } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import Avatar from "components/UI/Avatar";
import type {
  ChallengePlayAlongRun,
  ChallengeSong,
  ChallengeSubmission,
} from "feature/challenges/types/challenge.types";
import type {
  PlayAlongStanding,
  RecordingStanding,
} from "feature/challenges/utils/challengeStandings";
import {
  placeKeyClass,
  rankCardClass,
  rankScoreClass,
} from "feature/leadboard/components/rankRowStyles";
import { SongThumb } from "feature/songs/components/SongRow/SongRow";
import { useTranslation } from "hooks/useTranslation";
import { Check, Guitar, Music, Play, Trophy, Upload } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/**
 * Players down the side, the month's songs across the top, and one fact per
 * cell: either the best play-along accuracy or whether there is a recording,
 * never both at once.
 */

export type ChallengeTableView = "play" | "recordings";

/**
 * Column tracks, shared by the covers and every row so they line up. The song
 * tracks give way first on a narrow page; from `xl` the first one also holds
 * the view switch.
 */
const GRID: Record<ChallengeTableView, string> = {
  play: "grid grid-cols-[minmax(5.5rem,1fr)_repeat(var(--songs),minmax(0,3.25rem))] md:grid-cols-[minmax(9rem,1fr)_repeat(var(--songs),minmax(0,10.5rem))] md:gap-x-2 xl:grid-cols-[minmax(16rem,1fr)_repeat(var(--songs),minmax(0,10.5rem))]",
  recordings:
    "grid grid-cols-[minmax(5.5rem,1fr)_repeat(var(--songs),minmax(0,2.5rem))_1.5rem] md:grid-cols-[minmax(9rem,1fr)_repeat(var(--songs),minmax(0,9.5rem))_4rem] md:gap-x-2 xl:grid-cols-[minmax(16rem,1fr)_repeat(var(--songs),minmax(0,9.5rem))_4rem]",
};

const ROW_PADDING = "px-2.5 md:px-4";

interface ChallengeTableProps {
  view: ChallengeTableView;
  /** Play along / Recordings; a board without play-along has nothing to switch. */
  viewSwitch?: ReactNode;
  /** The columns: every song, or only those that can be played along to. */
  songs: ChallengeSong[];
  recordingStandings: RecordingStanding[];
  playAlongStandings: PlayAlongStanding[];
  /** Who holds the best run on each song, by song id. */
  leaders: Map<string, string>;
  clearedSongIds: Set<string>;
  currentUserId: string | null;
  isLoading: boolean;
  onOpenSong: (song: ChallengeSong) => void;
  onPlayAlong: (song: ChallengeSong) => void;
  onSubmit: (song: ChallengeSong) => void;
  onWatch: (submission: ChallengeSubmission) => void;
}

interface PlayerRowProps {
  view: ChallengeTableView;
  player: Pick<RecordingStanding, "userId" | "userName" | "userAvatarUrl">;
  place: number;
  isMe: boolean;
  children: ReactNode;
}

const PlayerRow = ({ view, player, place, isMe, children }: PlayerRowProps) => {
  // Play-along is ranked song by song, so its rows carry no place or medal.
  const isRanked = view === "recordings";
  return (
    <li className={rankCardClass(place, isMe, isRanked)}>
      <div className={cn("relative z-10 h-14 items-center md:h-[3.75rem]", ROW_PADDING, GRID[view])}>
        <div className='flex min-w-0 items-center gap-1.5 md:gap-3.5'>
          {isRanked && (
            <span
              translate='no'
              className={cn(
                "h-7 w-7 text-lg md:h-9 md:w-10 md:text-2xl",
                placeKeyClass(place, isMe),
              )}>
              {place}
            </span>
          )}
          <Link
            href={`/user/${player.userId}`}
            title={player.userName}
            className='flex min-w-0 items-center gap-3.5 hover:underline'>
            <Avatar
              size='sm'
              name={player.userName || "?"}
              avatarURL={player.userAvatarUrl || undefined}
              className='hidden shrink-0 md:inline-block'
            />
            <span
              translate='no'
              className={cn(
                "truncate text-[13px] font-bold md:text-base",
                isMe ? "text-cyan-300" : "text-zinc-100",
              )}>
              {player.userName}
            </span>
          </Link>
        </div>
        {children}
      </div>
    </li>
  );
};

const AccuracyCell = ({
  run,
  isLeader,
  isMe,
}: {
  run: ChallengePlayAlongRun | undefined;
  isLeader: boolean;
  isMe: boolean;
}) => (
  <div className='flex justify-center'>
    {run && (
      <span
        translate='no'
        className={cn(
          "flex h-9 items-center justify-center rounded-lg px-1 pt-1 font-teko text-xl font-semibold tabular-nums leading-none md:min-w-[5rem] md:text-3xl",
          isLeader
            ? "bg-amber-400 text-zinc-950"
            : isMe
              ? "text-cyan-300"
              : "text-zinc-100",
        )}>
        {run.bestAccuracy.toFixed(1)}
        <span className='hidden md:inline'>%</span>
      </span>
    )}
  </div>
);

const RecordingCell = ({
  submission,
  label,
  onWatch,
}: {
  submission: ChallengeSubmission | undefined;
  label: string;
  onWatch: (submission: ChallengeSubmission) => void;
}) => (
  <div className='flex justify-center'>
    {submission && (
      <button
        type='button'
        aria-label={label}
        title={label}
        onClick={() => onWatch(submission)}
        className={cn(
          PRESSABLE,
          "group/watch flex h-9 w-8 items-center justify-center rounded-lg border-b-black/25 bg-emerald-500 text-black transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white md:h-10 md:w-10",
        )}>
        {/* A tick to read, a play sign once the mouse says it can be watched. */}
        <Check className='h-5 w-5 group-hover/watch:hidden' strokeWidth={3} />
        <Play className='hidden h-5 w-5 fill-current group-hover/watch:block' />
      </button>
    )}
  </div>
);

export const ChallengeTable = ({
  view,
  viewSwitch,
  songs,
  recordingStandings,
  playAlongStandings,
  leaders,
  clearedSongIds,
  currentUserId,
  isLoading,
  onOpenSong,
  onPlayAlong,
  onSubmit,
  onWatch,
}: ChallengeTableProps) => {
  const { t } = useTranslation("challenges");
  const isPlay = view === "play";
  const isEmpty = (isPlay ? playAlongStandings : recordingStandings).length === 0;

  /** The one thing to do about a song in this view. */
  const action = (song: ChallengeSong, className: string) => {
    if (isPlay) {
      return (
        <Button variant='ghost' className={className} onClick={() => onPlayAlong(song)}>
          <Guitar className='md:hidden xl:block' />
          {t("play_along.play")}
        </Button>
      );
    }
    if (clearedSongIds.has(song.songId)) {
      return (
        <span
          className={cn(
            "flex h-9 items-center justify-center gap-2 rounded-lg bg-emerald-500/15 text-sm font-semibold text-emerald-400",
            className,
          )}>
          <Check className='h-4 w-4 md:hidden xl:block' strokeWidth={3} />
          {t("board.done")}
        </span>
      );
    }
    return (
      <Button
        variant='ghost'
        disabled={!currentUserId}
        className={className}
        onClick={() => onSubmit(song)}>
        <Upload className='md:hidden xl:block' />
        {t("board.submit")}
      </Button>
    );
  };

  // On a phone the columns are too narrow for buttons, so what is left to do
  // gets its own list — above the ranking, which can be any length.
  const todo = isPlay ? songs : songs.filter((song) => !clearedSongIds.has(song.songId));

  return (
    <div style={{ "--songs": songs.length } as CSSProperties}>
      <div className='relative'>
        {viewSwitch && (
          <div className='mb-5 xl:absolute xl:bottom-0 xl:left-4 xl:z-10 xl:mb-0'>
            {viewSwitch}
          </div>
        )}

        {todo.length > 0 && (
          <ul className='mb-6 space-y-2 md:hidden'>
            {todo.map((song) => (
              <li
                key={song.songId}
                className='flex items-center gap-3 rounded-lg bg-zinc-800/40 p-3'>
                <SongThumb size='sm' coverUrl={song.coverUrl} />
                <span
                  translate='no'
                  className='min-w-0 flex-1 truncate text-[15px] font-bold text-zinc-50'>
                  {song.title}
                </span>
                {action(song, "h-11 shrink-0 px-4")}
              </li>
            ))}
          </ul>
        )}

        <div className={cn(ROW_PADDING, GRID[view])}>
          <span />
          {songs.map((song) => (
            <div key={song.songId} className='flex min-w-0 flex-col items-center gap-2.5'>
              <button
                type='button'
                onClick={() => onOpenSong(song)}
                title={`${song.title} · ${song.artist}`}
                className='group flex w-full flex-col items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'>
                <span className='sr-only'>
                  {t("board.listen", { title: song.title, artist: song.artist })}
                </span>
                <SongThumb
                  coverUrl={song.coverUrl}
                  className='aspect-square h-auto w-full max-w-[2.25rem] rounded md:h-auto md:w-full md:max-w-[6.5rem] md:rounded-lg'>
                  <span className='force-dark absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100'>
                    <Play className='h-4 w-4 fill-current md:h-6 md:w-6' />
                  </span>
                </SongThumb>
                <span
                  aria-hidden
                  translate='no'
                  className='hidden text-center text-sm font-bold text-zinc-50 md:line-clamp-2'>
                  {song.title}
                </span>
              </button>
              <div className='mt-auto hidden w-full justify-center md:flex'>
                {action(song, "w-full max-w-[7.5rem] px-2")}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className='mt-3 md:mt-5'>
        {isLoading ? (
          <div className='space-y-1.5' aria-busy='true'>
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} variant='block' className='h-14 md:h-[3.75rem]' />
            ))}
          </div>
        ) : isEmpty ? (
          <EmptyState
            size='compact'
            icon={isPlay ? <Trophy /> : <Music />}
            title={t(isPlay ? "play_along.ranking_empty" : "runs.empty")}
          />
        ) : (
          <ol className='space-y-1.5'>
            {isPlay
              ? playAlongStandings.map((player, index) => {
                  const isMe = player.userId === currentUserId;
                  return (
                    <PlayerRow
                      key={player.userId}
                      view={view}
                      player={player}
                      place={index + 1}
                      isMe={isMe}>
                      {songs.map((song) => (
                        <AccuracyCell
                          key={song.songId}
                          run={player.runs.get(song.songId)}
                          isLeader={leaders.get(song.songId) === player.userId}
                          isMe={isMe}
                        />
                      ))}
                    </PlayerRow>
                  );
                })
              : recordingStandings.map((player, index) => {
                  const isMe = player.userId === currentUserId;
                  return (
                    <PlayerRow
                      key={player.userId}
                      view={view}
                      player={player}
                      place={index + 1}
                      isMe={isMe}>
                      {songs.map((song) => (
                        <RecordingCell
                          key={song.songId}
                          submission={player.recordings.get(song.songId)}
                          label={t("board.watch", {
                            name: player.userName,
                            title: song.title,
                          })}
                          onWatch={onWatch}
                        />
                      ))}
                      <span
                        translate='no'
                        className={cn(
                          "text-right",
                          rankScoreClass(index + 1, isMe, "compact"),
                          "md:text-4xl md:leading-none",
                        )}>
                        {player.recordings.size}
                        <span className='hidden text-2xl text-zinc-400 md:inline'>
                          /{songs.length}
                        </span>
                      </span>
                    </PlayerRow>
                  );
                })}
          </ol>
        )}
      </div>
    </div>
  );
};
