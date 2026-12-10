import { cn } from "assets/lib/utils";
import type { UserSongProgress } from "feature/songs/services/userSongProgress.service";
import type { SongArrangement } from "feature/songs/types/songs.type";
import {
  ARRANGEMENT_META,
  ARRANGEMENT_ORDER,
  formatPlayTime,
} from "feature/songs/utils/arrangements.utils";
import { useTranslation } from "hooks/useTranslation";

interface ArrangementStripProps {
  progress: UserSongProgress | null;
  selected: SongArrangement | null;
  onSelect: (arrangement: SongArrangement | null) => void;
  /** The panel these tabs switch; it sits right under them. */
  panelId: string;
}

interface TabData {
  key: SongArrangement | null;
  label: string;
  dot?: string;
  playMs: number;
  sessions: number;
}

/**
 * Arrangement tabs: the whole song plus Lead / Rhythm / Bass, each with its own
 * play time. The picked tab shares its face with the panel below, which shows
 * that arrangement's numbers, marks and section mastery.
 */
export const ArrangementStrip = ({
  progress,
  selected,
  onSelect,
  panelId,
}: ArrangementStripProps) => {
  const { t } = useTranslation("songs");
  const tabs: TabData[] = [
    {
      key: null,
      label: t("arrangements.whole_song"),
      playMs: progress?.totalPracticeMs ?? 0,
      sessions: progress?.sessionCount ?? 0,
    },
    ...ARRANGEMENT_ORDER.map((arrangement) => {
      const slice = progress?.arrangements[arrangement];
      return {
        key: arrangement,
        label: t(`arrangements.${arrangement}.label`, ARRANGEMENT_META[arrangement].label),
        dot: ARRANGEMENT_META[arrangement].dot,
        playMs: slice?.totalPracticeMs ?? 0,
        sessions: slice?.sessionCount ?? 0,
      };
    }),
  ];

  return (
    <div
      role='tablist'
      aria-label={t("arrangements.title")}
      className='grid grid-cols-4 gap-1'>
      {tabs.map((tab) => {
        const isActive = selected === tab.key;
        const hasTime = tab.playMs > 0 || tab.sessions > 0;
        return (
          <button
            key={tab.key ?? "song"}
            type='button'
            role='tab'
            aria-selected={isActive}
            aria-controls={panelId}
            onClick={() => onSelect(tab.key)}
            className={cn(
              "flex min-w-0 flex-col justify-between gap-1 rounded-t-lg px-2 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring sm:px-6",
              isActive
                ? "bg-zinc-800/40"
                : "bg-zinc-800/[0.15] hover:bg-zinc-800/25"
            )}>
            <span className='flex min-w-0 items-center gap-1.5 sm:gap-2'>
              {tab.dot && (
                <span
                  aria-hidden
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    tab.dot,
                    !isActive && !hasTime && "opacity-40"
                  )}
                />
              )}
              <span
                className={cn(
                  "min-w-0 break-words text-xs font-bold leading-tight sm:text-sm",
                  isActive ? "text-zinc-100" : "text-zinc-400"
                )}>
                {tab.label}
              </span>
            </span>
            <span className='whitespace-nowrap text-xs tabular-nums text-zinc-400'>
              {hasTime ? formatPlayTime(tab.playMs) : "—"}
            </span>
          </button>
        );
      })}
    </div>
  );
};
