import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { FolderOpen, Music, Play, Trash2, Video } from "lucide-react";
import type { TakeEntry } from "types/takes";

import { formatClock } from "../hooks/useTakeClock";
import { useTakeStore } from "../store/takeStore";

export const TAKES_QUERY_KEY = ["takes", "list"] as const;
const FOLDER_QUERY_KEY = ["takes", "folder"] as const;

function TakeRow({ take, isNew, onRemoved }: { take: TakeEntry; isNew: boolean; onRemoved: () => void }) {
  const { t } = useTranslation("session");
  const main = take.files.find((file) => file.role !== "backing") ?? take.files[0];
  const Icon = take.kind === "video" ? Video : Music;
  const when = new Date(take.createdAt).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const detail = [when, take.durationSec !== null ? formatClock(take.durationSec) : null, take.kind === "video" ? "MP4" : "WAV"]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className='flex items-center gap-2'>
      <button
        type='button'
        onClick={() => main && window.takes?.open(main.name)}
        title={t("takes.play")}
        className={cn(
          "group flex h-16 min-w-0 flex-1 items-center gap-4 rounded-xl px-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400",
          isNew ? "bg-emerald-500/10 hover:bg-emerald-500/15" : "bg-zinc-800/50 hover:bg-zinc-800",
        )}>
        <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-zinc-400'>
          <Icon className='h-4 w-4' />
        </span>
        <span className='min-w-0 flex-1'>
          <span className='flex items-center gap-2'>
            <span className='truncate text-sm font-semibold text-zinc-100'>{take.title || t("takes.untitled")}</span>
            {isNew && (
              <span className='shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300'>
                {t("takes.just_saved")}
              </span>
            )}
          </span>
          <span className='block truncate text-xs text-zinc-400'>{detail}</span>
        </span>
        <Play className='h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-zinc-200' />
      </button>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        onClick={() => main && window.takes?.reveal(main.name)}
        title={t("takes.show_in_folder")}
        aria-label={t("takes.show_in_folder")}
        className='text-zinc-400'>
        <FolderOpen />
      </Button>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        onClick={async () => {
          await window.takes?.remove(take.id);
          onRemoved();
        }}
        title={t("takes.delete")}
        aria-label={t("takes.delete")}
        className='text-zinc-400 hover:text-red-400'>
        <Trash2 />
      </Button>
    </div>
  );
}

/** What has been recorded, newest first, and the folder it is in. */
export function TakesPane({ takes, onNewTake }: { takes: TakeEntry[]; onNewTake: () => void }) {
  const { t } = useTranslation("session");
  const queryClient = useQueryClient();
  const lastSaved = useTakeStore((state) => state.lastSaved);
  const folder = useQuery({
    queryKey: FOLDER_QUERY_KEY,
    queryFn: () => window.takes?.getFolder() ?? "",
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: TAKES_QUERY_KEY });

  const handleChooseFolder = async () => {
    const chosen = await window.takes?.chooseFolder();
    if (!chosen) return;
    await queryClient.invalidateQueries({ queryKey: FOLDER_QUERY_KEY });
    await refresh();
  };

  return (
    <div className='flex flex-col gap-6'>
      <div className='flex max-h-[min(460px,calc(100dvh-16rem))] min-h-40 flex-col gap-2 overflow-y-auto pr-1 [&::-webkit-scrollbar-thumb]:bg-zinc-700 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5'>
        {takes.length === 0 ? (
          <p className='py-10 text-center text-sm text-zinc-400'>{t("takes.empty")}</p>
        ) : (
          takes.map((take) => (
            <TakeRow key={take.id} take={take} isNew={take.id === lastSaved?.id} onRemoved={refresh} />
          ))
        )}
      </div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <span className='min-w-0 truncate text-xs text-zinc-500'>{folder.data}</span>
        <div className='flex flex-wrap gap-2'>
          <Button type='button' variant='ghost' onClick={() => window.takes?.openFolder()}>
            <FolderOpen />
            {t("takes.open_folder")}
          </Button>
          <Button type='button' variant='ghost' onClick={handleChooseFolder}>
            {t("takes.change_folder")}
          </Button>
          <Button type='button' onClick={onNewTake}>
            {t("takes.tab.new")}
          </Button>
        </div>
      </div>
    </div>
  );
}
