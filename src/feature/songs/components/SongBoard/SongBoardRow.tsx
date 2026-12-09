import { PRESSABLE } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import { cn } from "assets/lib/utils";
import { formatDistanceToNowStrict } from "date-fns";
import { SongProgressButton } from "feature/songs/components/SongBoard/SongProgressButton";
import { SongPartField } from "feature/songs/components/SongPartMarks/SongPartField";
import {
  SONG_ARTIST_CLASS,
  SONG_TITLE_CLASS,
  SongThumb,
} from "feature/songs/components/SongRow/SongRow";
import { TierBadge } from "feature/songs/components/SongsGrid/TierBadge";
import type { UserSongProgress } from "feature/songs/services/userSongProgress.service";
import type { Song, SongPart } from "feature/songs/types/songs.type";
import {
  ARRANGEMENT_META,
  formatPlayTime,
  getPracticedArrangements,
} from "feature/songs/utils/arrangements.utils";
import { songCoverLayoutId } from "feature/songs/utils/songCoverLayout";
import { getEffectiveSongTuning, songTuningLabel } from "feature/songs/utils/songTuning";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import { useSharedElement } from "lib/motion/useSharedElement";
import { Heart, Play } from "lucide-react";

// Every cell of the row is a quiet label over a 30px value line, so numbers,
// the "I can play" field and the backing ring all sit on the same two lines.
const CELL_LABEL_CLASS = "whitespace-nowrap text-xs font-medium leading-4 text-zinc-500";
const CELL_VALUE_CLASS =
  "mt-1.5 flex h-[30px] items-center gap-1.5 whitespace-nowrap text-[15px] font-bold tabular-nums";

const StatCell = ({
  label,
  value,
  muted,
  quiet,
}: {
  label: string;
  value: string;
  muted?: boolean;
  /** A phrase rather than a figure ("3 days ago") — set lighter. */
  quiet?: boolean;
}) => (
  <div className='min-w-0'>
    <p className={CELL_LABEL_CLASS}>{label}</p>
    <p
      className={cn(
        CELL_VALUE_CLASS,
        muted
          ? "font-medium text-zinc-600"
          : quiet
            ? "text-sm font-medium text-zinc-200"
            : "text-zinc-100",
      )}>
      {/* The figure leads; its unit ("min") steps back. */}
      {muted || quiet
        ? value
        : value.split(" ").map((token, index) =>
            /^\d/.test(token) ? (
              <span key={index}>{token}</span>
            ) : (
              <span key={index} className='text-[13px] font-medium text-zinc-400'>
                {token}
              </span>
            ),
          )}
    </p>
  </div>
);

const RING_RADIUS = 9;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** Progress ring of the backing-track cell: how much of the song was hit. */
const AccuracyRing = ({ percent }: { percent: number | null }) => (
  <svg viewBox='0 0 24 24' aria-hidden className='h-[22px] w-[22px] shrink-0 -rotate-90'>
    <circle
      cx='12'
      cy='12'
      r={RING_RADIUS}
      fill='none'
      strokeWidth='3.5'
      className='stroke-zinc-700'
    />
    {percent !== null && (
      <circle
        cx='12'
        cy='12'
        r={RING_RADIUS}
        fill='none'
        strokeWidth='3.5'
        strokeLinecap='round'
        strokeDasharray={`${(Math.min(100, Math.max(0, percent)) / 100) * RING_LENGTH} ${RING_LENGTH}`}
        className='stroke-amber-400'
      />
    )}
  </svg>
);

interface SongBoardRowProps {
  song: Song;
  progress: UserSongProgress | null;
  onOpenDetails: () => void;
  onPractice: () => void;
  /** Favorites page: shows a heart toggle instead of relying on the card menu. */
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onPartsChange?: (parts: SongPart[]) => void;
  /**
   * The song's pinned tab has a recording on this computer. Leave undefined
   * where recordings don't exist (the browser) — the row then shows the best
   * accuracy on its own, as it always did.
   */
  hasBacking?: boolean;
}

/**
 * Board row: one song of the repertoire with its practice stats
 * (sessions, play time, last practice, best GP accuracy) and tier.
 */
export const SongBoardRow = ({
  song,
  progress,
  onOpenDetails,
  onPractice,
  isFavorite,
  onToggleFavorite,
  onPartsChange,
  hasBacking,
}: SongBoardRowProps) => {
  const { t } = useTranslation("songs");
  const dateLocale = useDateFnsLocale();
  const sessionCount = progress?.sessionCount ?? 0;
  const totalPracticeMs = progress?.totalPracticeMs ?? 0;
  const lastPracticedAt = progress?.lastPracticedAt ?? null;
  const bestAccuracy = progress?.bestAccuracy ?? null;
  const hasPracticed = sessionCount > 0 || totalPracticeMs > 0;
  const practicedArrangements = getPracticedArrangements(progress?.arrangements);
  const { layoutDependency, runAfterSnapshot } = useSharedElement();
  const tuningId = getEffectiveSongTuning(song, progress);

  const lastPracticeLabel = lastPracticedAt
    ? formatDistanceToNowStrict(lastPracticedAt, {
        addSuffix: true,
        locale: dateLocale,
      })
    : "—";

  return (
    <div
      onClick={() => runAfterSnapshot(onOpenDetails)}
      className='group flex cursor-pointer items-center gap-4 rounded-xl bg-zinc-800/40 p-4 transition-background hover:bg-zinc-800/60 md:gap-6 md:px-5 md:py-[18px] 2xl:gap-8'>
      {/* Cover — morphs into the detail view's cover (see songCoverLayout) */}
      <SongThumb
        coverUrl={song.coverUrl}
        alt={`${song.title} cover`}
        layoutId={songCoverLayoutId(song.id)}
        layoutDependency={layoutDependency}
      />

      {/* Title / artist (+ compact stats below lg) */}
      <div className='min-w-0 flex-1'>
        <p translate='no' className={SONG_TITLE_CLASS}>
          {song.title}
        </p>
        <p translate='no' className={SONG_ARTIST_CLASS}>
          {song.artist}
          {/* Set back from the artist so it never competes with the title. */}
          {tuningId && (
            <span className='text-zinc-500'> · {songTuningLabel(tuningId)}</span>
          )}
        </p>
        <div className='mt-2 flex min-w-0 items-center gap-2'>
          {practicedArrangements.map(({ arrangement, progress: slice }) => (
            <Chip
              key={arrangement}
              color='gray'
              size='sm'
              title={`${t(`arrangements.${arrangement}.label`, ARRANGEMENT_META[arrangement].label)}: ${formatPlayTime(slice.totalPracticeMs)}`}
              className='shrink-0 gap-1.5 tabular-nums'>
              <span
                aria-hidden
                className={cn("h-1.5 w-1.5 rounded-full", ARRANGEMENT_META[arrangement].dot)}
              />
              <span className='hidden sm:inline'>
                {t(`arrangements.${arrangement}.label`, ARRANGEMENT_META[arrangement].label)}
              </span>
              <span className='sm:hidden'>{ARRANGEMENT_META[arrangement].short}</span>
              <span className='text-zinc-400'>{formatPlayTime(slice.totalPracticeMs)}</span>
            </Chip>
          ))}
          <p className='min-w-0 truncate text-xs text-zinc-500 2xl:hidden'>
            {hasPracticed ? (
              <>
                {sessionCount === 1
                  ? t("arrangements.session_one")
                  : t("arrangements.sessions", { count: sessionCount })}{" "}
                ·{" "}
                {formatPlayTime(totalPracticeMs)}
                {lastPracticedAt && <> · {lastPracticeLabel}</>}
                {bestAccuracy !== null && (
                  <>
                    {" "}
                    ·{" "}
                    <span className='font-semibold text-amber-400'>
                      {Math.round(bestAccuracy)}%
                    </span>
                  </>
                )}
              </>
            ) : (
              t("board.not_practiced")
            )}
          </p>
        </div>
        {/* "I can play" below lg — the row is too tight for a separate column */}
        {onPartsChange && (
          <div
            className='mt-3 lg:hidden'
            onClick={(e) => e.stopPropagation()}>
            <SongPartField
              parts={progress?.parts ?? []}
              onChange={onPartsChange}
            />
          </div>
        )}
      </div>

      {/* "I can play" column (lg+) */}
      {onPartsChange && (
        <div
          className='hidden w-[150px] shrink-0 lg:block'
          onClick={(e) => e.stopPropagation()}>
          <p className={CELL_LABEL_CLASS}>{t("parts.can_play")}</p>
          <SongPartField
            className='mt-1.5'
            parts={progress?.parts ?? []}
            onChange={onPartsChange}
          />
        </div>
      )}

      {/* Stats columns (2xl+) — below that the compact line under the title
          carries them, so the title keeps its width at common laptop sizes. */}
      <div className='hidden w-[340px] shrink-0 grid-cols-[56px_minmax(0,1fr)_minmax(0,1.4fr)] gap-8 2xl:grid'>
        <StatCell
          label={t("board.sessions")}
          value={hasPracticed ? String(sessionCount) : "—"}
          muted={!hasPracticed}
        />
        <StatCell
          label={t("board.play_time")}
          value={hasPracticed ? formatPlayTime(totalPracticeMs) : "—"}
          muted={!hasPracticed}
        />
        <StatCell
          label={t("board.last_practice")}
          value={lastPracticeLabel}
          muted={!lastPracticedAt}
          quiet
        />
      </div>

      {/* Backing track (sm+): is there one, and the best score played with it.
          Where recordings don't exist the cell falls back to the best accuracy. */}
      {hasBacking === undefined ? (
        <div className='hidden w-16 shrink-0 flex-col items-end sm:flex'>
          {bestAccuracy !== null ? (
            <>
              <span className={CELL_LABEL_CLASS}>{t("board.best")}</span>
              <span className={cn(CELL_VALUE_CLASS, "text-xl font-black text-amber-400")}>
                {Math.round(bestAccuracy)}%
              </span>
            </>
          ) : (
            <span
              aria-label={t("board.no_accuracy")}
              className='text-sm text-zinc-600'>
              —
            </span>
          )}
        </div>
      ) : (
        <div className='hidden w-[104px] shrink-0 sm:block'>
          <p className={CELL_LABEL_CLASS}>{t("board.backing")}</p>
          {!hasBacking ? (
            <p className={cn(CELL_VALUE_CLASS, "font-medium text-zinc-600")}>
              {t("board.backing_none")}
            </p>
          ) : bestAccuracy !== null ? (
            <p
              title={t("board.backing_best")}
              className={cn(CELL_VALUE_CLASS, "gap-2 text-zinc-100")}>
              <AccuracyRing percent={bestAccuracy} />
              {Math.round(bestAccuracy)}%
            </p>
          ) : (
            <p className={cn(CELL_VALUE_CLASS, "gap-2 text-[13px] font-medium text-zinc-400")}>
              <AccuracyRing percent={null} />
              {t("board.backing_unplayed")}
            </p>
          )}
        </div>
      )}

      <TierBadge song={song} className='h-9 w-9 shrink-0 text-sm' />

      {onToggleFavorite && (
        <button
          type='button'
          aria-label={isFavorite ? t("board.remove_favorite") : t("board.add_favorite")}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          className={cn(PRESSABLE, "border-b-black/30", 
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-background focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            isFavorite
              ? "bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 hover:text-rose-300"
              : "bg-white/10 text-zinc-200 hover:bg-white/15 hover:text-white",
          )}>
          <Heart className={cn("h-4 w-4", isFavorite && "fill-current")} />
        </button>
      )}

      {/* Only once the mic has scored a run of the tab — before that the
          dialog has nothing to show. */}
      {bestAccuracy !== null && <SongProgressButton song={song} />}

      <button
        type='button'
        aria-label={t("board.practice_song", { title: song.title })}
        onClick={(e) => {
          e.stopPropagation();
          onPractice();
        }}
        className={cn(PRESSABLE, "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-zinc-200 transition-background focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-white/15 hover:text-white border-b-black/30")}>
        <Play className='h-4 w-4 fill-current' />
      </button>
    </div>
  );
};
