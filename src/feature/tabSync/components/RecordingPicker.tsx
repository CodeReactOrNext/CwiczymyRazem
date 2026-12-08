import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import type { BackingTrackMeta } from "feature/backingTrack/types/backingTrack.types";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import { AudioLines, ChevronLeft, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { BackingTrackImportResult } from "types/backingTracks";

interface RecordingPickerProps {
  tabName: string;
  currentTrackId: string | null;
  onPick: (track: BackingTrackMeta) => void;
  onBack: () => void;
  /** Where Back leads, when it isn't My Tabs. */
  backLabel?: string;
}

const formatSize = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`;

/**
 * The recording for a tab: one already on this computer, a file from disk,
 * or one dropped onto the window. Files stay local (electron/backingTrackStore).
 */
export function RecordingPicker({
  tabName,
  currentTrackId,
  onPick,
  onBack,
  backLabel,
}: RecordingPickerProps) {
  const { t } = useTranslation("backing_track");
  const { isElectron } = useElectronWindowControls();
  const [library, setLibrary] = useState<BackingTrackMeta[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getBackingTrackApi()
      ?.listTracks()
      .then(
        (tracks) =>
          !cancelled &&
          setLibrary([...tracks].sort((a, b) => b.importedAt - a.importedAt)),
      )
      .catch(() => !cancelled && setLibrary([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const finish = (results: BackingTrackImportResult[]) => {
    for (const result of results) {
      if (!result.ok)
        toast.error(
          t("sync.import_failed", {
            name: result.fileName,
            message: result.message,
          }),
        );
    }
    const first = results.find((result) => result.ok);
    if (first && first.ok) onPick(first.track);
  };

  const importFrom = (load: () => Promise<BackingTrackImportResult[]>) => {
    setImporting(true);
    load()
      .then(finish)
      .catch(() => toast.error(t("sync.import_failed_generic")))
      .finally(() => setImporting(false));
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    const api = getBackingTrackApi();
    if (!api) return;
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => api.pathForFile(file))
      .filter((path): path is string => !!path);
    if (!paths.length) {
      toast.error(t("sync.no_path"));
      return;
    }
    importFrom(() => api.importPaths(paths.slice(0, 1)));
  };

  return (
    <div
      className={cn(
        "force-dark fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-zinc-950 text-zinc-100",
        isElectron && "pt-10",
      )}
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragOver(false);
      }}
      onDrop={onDrop}>
      <div className='px-5 py-4'>
        <Button variant='ghost' onClick={onBack}>
          <ChevronLeft />
          {backLabel ?? t("sync.back")}
        </Button>
      </div>
      <div className='mx-auto flex w-full max-w-[620px] flex-col gap-7 px-6 pb-16 pt-4'>
        <div>
          <h1 className='font-display text-2xl font-extrabold leading-tight'>
            {t("sync.picker_title", { name: tabName })}
          </h1>
          <p className='mt-2 text-sm text-zinc-500'>{t("sync.picker_body")}</p>
        </div>

        <div
          className={cn(
            "flex flex-col items-center gap-3 rounded-lg bg-zinc-900/60 px-6 py-10 text-center transition-colors",
            dragOver && "bg-emerald-500/10",
          )}>
          <AudioLines className='h-7 w-7 text-zinc-500' />
          <div className='font-display text-base font-bold'>
            {t("sync.drop")}
          </div>
          <div className='text-xs text-zinc-500'>{t("sync.formats")}</div>
          <Button
            variant='ghost'
            className='mt-1'
            loading={importing}
            onClick={() => {
              const api = getBackingTrackApi();
              if (api)
                importFrom(() =>
                  api.importTracks().then((results) => results.slice(0, 1)),
                );
            }}>
            {t("sync.choose_file")}
          </Button>
        </div>

        <div>
          <h2 className='mb-3 text-sm font-semibold text-zinc-400'>
            {t("sync.your_recordings")}
          </h2>
          {library === null ? (
            <div className='flex items-center gap-2 text-sm text-zinc-500'>
              <Loader2 className='h-4 w-4 animate-spin' />
              {t("sync.loading_recordings")}
            </div>
          ) : library.length === 0 ? (
            <p className='text-sm text-zinc-500'>{t("sync.no_recordings")}</p>
          ) : (
            <div className='flex flex-col gap-2'>
              {library.map((track) => (
                <div
                  key={track.id}
                  className='flex items-center gap-4 rounded-lg bg-zinc-900/60 py-3 pl-4 pr-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='truncate font-semibold'>{track.name}</div>
                    <div className='mt-0.5 text-xs text-zinc-500'>
                      {track.ext.replace(".", "").toUpperCase()} ·{" "}
                      {formatSize(track.size)}
                    </div>
                  </div>
                  <Button
                    size='sm'
                    variant={track.id === currentTrackId ? "ghost" : "default"}
                    onClick={() => onPick(track)}>
                    {track.id === currentTrackId
                      ? t("sync.in_use")
                      : t("sync.use")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
