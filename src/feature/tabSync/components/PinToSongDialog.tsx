import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "assets/components/ui/dialog";
import { Input } from "assets/components/ui/input";
import { cn } from "assets/lib/utils";
import { useUserSongs } from "feature/songs/hooks/useUserSongs";
import {
  attachGpFileToSong,
  getAllUserSongProgress,
} from "feature/songs/services/userSongProgress.service";
import type { Song } from "feature/songs/types/songs.type";
import { useTranslation } from "hooks/useTranslation";
import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface PinToSongDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  fileId: string;
  fileName: string;
  /** The part the player synced with, preselected when the song opens. */
  trackIndex: number;
  /** Names of the player's other tabs, to say which one a song would lose. */
  tabNames: Record<string, string>;
  /** The line under the title, when the sync tool's own doesn't fit (My Shelf). */
  description?: string;
  /** The toast once it is pinned, when the sync tool's own doesn't fit. */
  pinnedMessage?: (songTitle: string) => string;
  /** After the song has the tab: the song it went to. */
  onPinned?: (song: Song) => void;
}

/**
 * Gives a song from the player's lists this tab. The recording and its sync
 * stay with the tab (tabBackingKey), so the song plays exactly what was synced
 * here, and a fix made later in the tool reaches the song as well.
 */
export function PinToSongDialog({
  open,
  onOpenChange,
  userId,
  fileId,
  fileName,
  trackIndex,
  tabNames,
  description,
  pinnedMessage,
  onPinned,
}: PinToSongDialogProps) {
  const { t } = useTranslation("backing_track");
  const queryClient = useQueryClient();
  const { songs, isLoading } = useUserSongs(userId);
  const { data: progress } = useQuery({
    queryKey: ["songProgress", userId, "all"],
    queryFn: () => getAllUserSongProgress(userId),
    enabled: open,
  });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const all = useMemo(() => {
    const lists = songs
      ? [...songs.learning, ...songs.wantToLearn, ...songs.learned]
      : [];
    const seen = new Set<string>();
    return lists.filter((song) =>
      seen.has(song.id) ? false : (seen.add(song.id), true),
    );
  }, [songs]);
  const tabOf = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const entry of progress ?? []) map.set(entry.songId, entry.gpFileId);
    return map;
  }, [progress]);

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? all.filter((song) =>
        `${song.title} ${song.artist}`.toLowerCase().includes(needle),
      )
    : all;
  const pickedSong = all.find((song) => song.id === picked) ?? null;
  const pickedTab = pickedSong ? tabOf.get(pickedSong.id) : null;
  const replaces =
    pickedTab && pickedTab !== fileId
      ? (tabNames[pickedTab] ?? t("sync.pin_other_tab"))
      : null;

  const pin = async (song: Song) => {
    setSaving(true);
    try {
      await attachGpFileToSong(userId, song.id, fileId, fileName, trackIndex);
      await queryClient.invalidateQueries({
        queryKey: ["songProgress", userId],
      });
      toast.success(pinnedMessage?.(song.title) ?? t("sync.pin_done", { title: song.title }));
      onPinned?.(song);
      onOpenChange(false);
      setPicked(null);
    } catch {
      toast.error(t("sync.pin_failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='z-[90] flex flex-col gap-5 sm:max-w-md'
        overlayClassName='z-[85]'>
        <div className='pr-10'>
          <DialogTitle className='font-display text-xl font-extrabold'>
            {t("sync.pin_title")}
          </DialogTitle>
          <p className='mt-2 text-sm leading-relaxed text-zinc-400'>
            {description ?? t("sync.pin_body")}
          </p>
        </div>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("sync.pin_search")}
          autoFocus
        />
        <div className='flex max-h-72 flex-col gap-1.5 overflow-y-auto'>
          {isLoading ? (
            <div className='flex items-center gap-2 py-2 text-sm text-zinc-500'>
              <Loader2 className='h-4 w-4 animate-spin' />
              {t("sync.pin_loading")}
            </div>
          ) : shown.length === 0 ? (
            <p className='py-2 text-sm text-zinc-500'>{t("sync.pin_empty")}</p>
          ) : (
            shown.map((song) => {
              const active = song.id === picked;
              const songTab = tabOf.get(song.id);
              return (
                <button
                  key={song.id}
                  type='button'
                  aria-pressed={active}
                  onClick={() => setPicked(song.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                    active
                      ? "bg-emerald-500/15"
                      : "bg-zinc-800/35 hover:bg-zinc-800/70",
                  )}>
                  <span
                    className={cn(
                      "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full",
                      active ? "bg-emerald-500" : "bg-zinc-700/60",
                    )}>
                    {active && (
                      <span className='h-1.5 w-1.5 rounded-full bg-emerald-950' />
                    )}
                  </span>
                  {song.coverUrl ? (
                    <img
                      src={song.coverUrl}
                      alt=''
                      className='h-9 w-9 shrink-0 rounded object-cover'
                    />
                  ) : null}
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate font-semibold text-zinc-100'>
                      {song.title}
                    </span>
                    <span className='block truncate text-xs text-zinc-500'>
                      {song.artist}
                      {songTab === fileId
                        ? ` · ${t("sync.pin_this_tab")}`
                        : songTab
                          ? ` · ${t("sync.pin_has_tab")}`
                          : ""}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
        {replaces && (
          <p className='text-xs text-amber-300'>
            {t("sync.pin_replace", { name: replaces })}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <Button variant='ghost' onClick={() => onOpenChange(false)}>
            {t("sync.pin_cancel")}
          </Button>
          <Button
            disabled={!pickedSong || pickedTab === fileId}
            loading={saving}
            onClick={() => pickedSong && pin(pickedSong)}>
            {t("sync.pin_confirm")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
