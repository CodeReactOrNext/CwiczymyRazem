import { Button, PRESSABLE } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "assets/components/ui/dialog";
import { Input } from "assets/components/ui/input";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { tabBackingKey } from "feature/backingTrack/utils/tabBackingKey";
import {
  ARRANGEMENT_AUDIO_EXTENSIONS,
  ArrangementImportError,
  hasArrangementXml,
  importArrangement,
  isArrangementImportAvailable,
} from "feature/songPack/services/arrangementImport";
import { ensureSongPackRecording } from "feature/songPack/services/songPackBridge";
import { ARRANGEMENT_XML_EXTENSION } from "feature/songPack/utils/arrangementXml";
import { isSongPackTab } from "feature/songPack/utils/songPackFiles";
import { SongThumb } from "feature/songs/components/SongRow/SongRow";
import { TabUploadPanel, useTabFileDrop } from "feature/songs/components/TabUploadGuide/TabUploadGuide";
import { GP_EXTENSIONS, isGpFile, parseGpFile } from "feature/songs/services/gp5Parser.service";
import {
  fetchGpFileAsFile,
  getUserGpFiles,
  isLocalGpFileId,
  isLocalGpLibraryAvailable,
  MAX_GP_FILE_SIZE_BYTES,
  MAX_USER_GP_FILES,
  resolveUserGpFileUrl,
  saveUserGpFile,
  type UserGpFile,
} from "feature/songs/services/userGpFiles.service";
import type { UserSongProgress } from "feature/songs/services/userSongProgress.service";
import type { Song, SongArrangement } from "feature/songs/types/songs.type";
import { ARRANGEMENT_META, ARRANGEMENT_ORDER } from "feature/songs/utils/arrangements.utils";
import { sortTabsForSong, tabMatchesSong } from "feature/songs/utils/tabsForSong";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, Check, FileMusic, Link2Off, Loader2, Monitor, NotebookPen, Play } from "lucide-react";
import { useRouter } from "next/router";
import type { ChangeEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

type Phase = "pick" | "attach";
type Mode = "tab" | "free";

/** Above this many tabs the list gets a search field. */
const SEARCH_FROM = 8;

const MAX_SIZE_LABEL = `${(MAX_GP_FILE_SIZE_BYTES / (1024 * 1024)).toFixed(1)} MB`;

/** The filled or empty mark that makes a row of keys read as a choice. */
function ChoiceMark({ selected, className }: { selected: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        selected ? "bg-emerald-400 text-emerald-950" : "bg-white/10 text-transparent",
        className,
      )}>
      <Check className='h-2/3 w-2/3' strokeWidth={3} />
    </span>
  );
}

/**
 * The part being played, as keys marked the same way as the mode tiles below,
 * so both questions read as choices. The last key leaves the part unset.
 */
function PartKeys({
  value,
  onChange,
  label,
}: {
  value: SongArrangement | null;
  onChange: (arrangement: SongArrangement | null) => void;
  label: string;
}) {
  const { t } = useTranslation("songs");
  const options: (SongArrangement | null)[] = [...ARRANGEMENT_ORDER, null];

  return (
    <div role='radiogroup' aria-label={label} className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
      {options.map((option) => {
        const selected = value === option;
        const meta = option ? ARRANGEMENT_META[option] : null;
        return (
          <button
            key={option ?? "none"}
            type='button'
            role='radio'
            aria-checked={selected}
            onClick={() => onChange(option)}
            className={cn(
              PRESSABLE,
              "flex h-12 items-center gap-2.5 rounded-lg border-b-black/30 px-4 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              selected ? "bg-emerald-500/15 text-white" : "bg-white/5 text-zinc-300 hover:bg-white/10",
            )}>
            {meta && <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", meta.dot)} />}
            <span className='min-w-0 flex-1 truncate'>
              {option && meta ? t(`arrangements.${option}.label`, meta.label) : t("picker.any_part")}
            </span>
            <ChoiceMark selected={selected} className='h-5 w-5' />
          </button>
        );
      })}
    </div>
  );
}

/** One practice mode as a big key: a preview of the screen, then what it is. */
function ModeTile({
  selected,
  onSelect,
  title,
  hint,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  /** One short line: what plays on screen in this mode. */
  hint: string;
  children: ReactNode;
}) {
  return (
    <button
      type='button'
      role='radio'
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        PRESSABLE,
        "relative flex items-center gap-4 rounded-lg border-b-black/30 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:flex-col sm:items-stretch sm:gap-5 sm:p-5",
        // The option not taken steps back, so the pair reads as one choice of two.
        selected ? "bg-emerald-500/15" : "bg-white/5 hover:bg-white/10",
      )}>
      <span className='flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 sm:h-24 sm:w-full'>
        {children}
      </span>
      <span className='min-w-0 flex-1 pr-9'>
        <span className={cn("block text-base font-bold", selected ? "text-white" : "text-zinc-300")}>{title}</span>
        <span className='mt-0.5 block text-[13px] font-normal leading-snug text-zinc-400'>{hint}</span>
      </span>
      {/* Both tiles carry the mark, filled on one: a radio pair at a glance. */}
      <ChoiceMark
        selected={selected}
        className='absolute right-3 top-1/2 h-6 w-6 -translate-y-1/2 sm:bottom-5 sm:right-5 sm:top-auto sm:translate-y-0'
      />
    </button>
  );
}

const TAB_STRINGS = [16, 30, 44, 58, 72, 86];
// An open A minor arpeggio, one fret number per string crossed.
const TAB_NOTES: [x: number, y: number, fret: number][] = [
  [30, 72, 0],
  [62, 58, 2],
  [94, 44, 2],
  [126, 30, 1],
  [158, 16, 0],
  [190, 30, 1],
  [222, 44, 2],
];

/** A few bars of tablature; bare strings and a label while the song has no tab. */
function TabPreview({ emptyLabel }: { emptyLabel?: string }) {
  return (
    <svg viewBox='0 0 252 102' aria-hidden className='h-full w-full'>
      {TAB_STRINGS.map((y) => (
        <line
          key={y}
          x1='10'
          x2='242'
          y1={y}
          y2={y}
          strokeWidth='1.5'
          className={emptyLabel ? "stroke-zinc-800" : "stroke-zinc-700"}
        />
      ))}
      {emptyLabel ? (
        <>
          <rect x='66' y='38' width='120' height='26' className='fill-zinc-900' />
          <text x='126' y='56' textAnchor='middle' className='fill-zinc-500 text-[13px] font-semibold'>
            {emptyLabel}
          </text>
        </>
      ) : (
        TAB_NOTES.map(([x, y, fret]) => (
          <g key={x}>
            <rect x={x - 8} y={y - 9} width='16' height='18' className='fill-zinc-900' />
            <text x={x} y={y + 5} textAnchor='middle' className='fill-white text-sm font-bold'>
              {fret}
            </text>
          </g>
        ))
      )}
    </svg>
  );
}

/** Free practice in small: the song's video with its sections along the scrubber. */
function VideoPreview() {
  return (
    <span className='flex h-full w-full flex-col'>
      <span className='flex flex-1 items-center justify-center'>
        <span className='flex h-6 w-9 items-center justify-center rounded-md bg-red-500 sm:h-9 sm:w-14 sm:rounded-lg'>
          <Play className='h-3 w-3 fill-white text-white sm:h-4 sm:w-4' />
        </span>
      </span>
      <span className='flex gap-1 px-2 pb-2 sm:px-4 sm:pb-3'>
        <span className='h-1 flex-[2] rounded-full bg-white/30 sm:h-1.5' />
        <span className='h-1 flex-[4] rounded-full bg-white/10 sm:h-1.5' />
        <span className='h-1 flex-[3] rounded-full bg-white/10 sm:h-1.5' />
        <span className='h-1 flex-[2] rounded-full bg-white/10 sm:h-1.5' />
      </span>
    </span>
  );
}

/** The tabs already in My Tabs: the song's own first, each one press from attached. */
function UploadedTabs({
  userId,
  songTitle,
  disabled,
  onSelect,
}: {
  userId: string;
  songTitle: string;
  disabled: boolean;
  onSelect: (gpFileId: string, gpFileName: string) => Promise<void>;
}) {
  const { t } = useTranslation("songs");
  const [files, setFiles] = useState<UserGpFile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    getUserGpFiles(userId)
      .then(setFiles)
      .catch(() => toast.error(t("picker.load_error")))
      .finally(() => setIsLoading(false));
  }, [userId]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const sorted = sortTabsForSong(files, songTitle);
    return query ? sorted.filter((file) => file.name.toLowerCase().includes(query)) : sorted;
  }, [files, songTitle, search]);

  if (isLoading) {
    return (
      <div className='grid gap-2 sm:grid-cols-2' aria-busy='true'>
        <Skeleton className='h-12 rounded-lg' />
        <Skeleton className='h-12 rounded-lg' />
      </div>
    );
  }

  // Nothing uploaded yet: the drop area above already says what to do.
  if (files.length === 0) return null;

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='text-sm font-semibold text-white'>{t("picker.your_tabs")}</p>
        {files.length > SEARCH_FROM && (
          <Input
            type='search'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("picker.search_tabs")}
            aria-label={t("picker.search_tabs")}
            className='h-9 w-full sm:w-64'
          />
        )}
      </div>

      <div className='grid max-h-56 gap-2 overflow-y-auto pb-1 pr-1 sm:grid-cols-2'>
        {visible.map((file) => (
          <button
            key={file.id}
            type='button'
            disabled={disabled || !!loadingId}
            onClick={async () => {
              setLoadingId(file.id);
              try {
                await onSelect(file.id, file.name);
              } catch {
                toast.error(t("picker.attach_error"));
                setLoadingId(null);
              }
            }}
            className={cn(
              PRESSABLE,
              "flex min-h-12 w-full items-center gap-3 rounded-lg border-b-black/30 bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
            )}>
            {loadingId === file.id ? (
              <Loader2 className='h-4 w-4 shrink-0 animate-spin text-zinc-300' />
            ) : (
              <FileMusic className='h-4 w-4 shrink-0 text-zinc-400' />
            )}
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm text-white'>{file.name}</span>
              {tabMatchesSong(file.name, songTitle) ? (
                <span className='block text-xs font-normal text-emerald-400'>{t("picker.matches_song")}</span>
              ) : (
                file.location !== "cloud" && (
                  <span className='flex items-center gap-1 text-xs font-normal text-amber-300/90'>
                    <Monitor className='h-3 w-3 shrink-0' />
                    {t("picker.desktop_only")}
                  </span>
                )
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Adding a tab to the song: the same drop area and formats as the upload in
 * My Tabs, with the tabs already uploaded in between, one press from attached.
 */
function TabAttachDialog({
  song,
  userId,
  onAttached,
  onBack,
  onClose,
}: {
  song: Song;
  userId: string;
  onAttached: (gpFileId: string, gpFileName: string) => Promise<void>;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("songs");
  const { t: tLibrary } = useTranslation("library");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLocalLibrary = isLocalGpLibraryAvailable();
  // Arrangement files go straight into the desktop app's local libraries: they
  // never go through the upload a Guitar Pro file can take.
  const takesArrangements = isArrangementImportAvailable();
  const accept = (
    takesArrangements
      ? [...GP_EXTENSIONS, ARRANGEMENT_XML_EXTENSION, ...ARRANGEMENT_AUDIO_EXTENSIONS]
      : [...GP_EXTENSIONS]
  ).join(",");

  const handleFiles = async (incoming: File[]) => {
    if (isSaving || incoming.length === 0) return;
    setError(null);

    if (takesArrangements && hasArrangementXml(incoming)) {
      setIsSaving(true);
      try {
        const { file, audioMissing } = await importArrangement(incoming);
        if (audioMissing) toast.warning(t("import_tab.arrangement_no_audio"));
        await onAttached(file.id, file.name);
      } catch (importError) {
        const isDesktopOnly = importError instanceof ArrangementImportError && importError.reason === "desktop_only";
        setError(t(isDesktopOnly ? "import_tab.arrangement_desktop_only" : "import_tab.arrangement_error"));
        setIsSaving(false);
      }
      return;
    }

    // Several files only come in where arrangements are taken: a tab among them is still a tab.
    const file = incoming.find((candidate) => isGpFile(candidate.name));
    if (!file) {
      setError(t("import_tab.unsupported", { formats: GP_EXTENSIONS.join(", ") }));
      return;
    }
    if (!isLocalLibrary && file.size > MAX_GP_FILE_SIZE_BYTES) {
      setError(tLibrary("gp.too_large", { max: MAX_SIZE_LABEL, names: file.name }));
      return;
    }

    setIsSaving(true);
    try {
      // A file that cannot be read would only fail later, inside the session.
      await parseGpFile(file);
    } catch {
      setError(t("import_tab.read_error"));
      setIsSaving(false);
      return;
    }
    try {
      const uploaded = await saveUserGpFile(userId, file);
      await onAttached(uploaded.id, uploaded.name);
    } catch {
      setError(t("picker.save_error"));
      setIsSaving(false);
    }
  };

  const { isDragging, dropProps } = useTabFileDrop((dropped) => void handleFiles(dropped));

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    void handleFiles(selected);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* The whole dialog takes the drop, so a near miss still lands. */}
      <DialogContent className='bg-zinc-950 sm:max-w-4xl' {...dropProps}>
        <div className='flex items-center gap-3 pr-12'>
          <Button type='button' variant='ghost' size='icon' aria-label={t("common:back")} onClick={onBack}>
            <ArrowLeft />
          </Button>
          <div className='min-w-0'>
            <DialogTitle className='text-lg font-semibold text-white'>{t("picker.add_tab")}</DialogTitle>
            <p className='truncate text-sm text-zinc-400'>
              {song.title} · {song.artist}
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type='file'
          accept={accept}
          multiple={takesArrangements}
          className='hidden'
          onChange={handleFileInput}
        />

        <TabUploadPanel
          isDragging={isDragging}
          onChooseFiles={() => fileInputRef.current?.click()}
          takesArrangements={takesArrangements}
          limitNote={
            isLocalLibrary
              ? tLibrary("gp.upload_guide_limit_desktop")
              : tLibrary("gp.upload_guide_limit_cloud", { max: MAX_USER_GP_FILES, size: MAX_SIZE_LABEL })
          }
          busyLabel={isSaving ? t("detail.saving") : undefined}
          error={error}>
          <UploadedTabs userId={userId} songTitle={song.title} disabled={isSaving} onSelect={onAttached} />
        </TabUploadPanel>
      </DialogContent>
    </Dialog>
  );
}

interface SongPracticePickerModalProps {
  song: Song;
  userId: string;
  progress: UserSongProgress | null;
  onAttachGpFile: (songId: string, gpFileId: string, gpFileName: string, trackIndex?: number) => Promise<void>;
  onDetachGpFile: (songId: string) => Promise<void>;
  onClose: () => void;
}

export function SongPracticePickerModal({
  song,
  userId,
  progress,
  onAttachGpFile,
  onDetachGpFile,
  onClose,
}: SongPracticePickerModalProps) {
  const { t } = useTranslation("songs");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("pick");
  const [isDetaching, setIsDetaching] = useState(false);
  // The part being played is picked before the mode, so every route below
  // books its time on that arrangement. Starts on the last one played.
  const [arrangement, setArrangement] = useState<SongArrangement | null>(
    progress?.lastArrangement ?? null
  );

  const hasGpFile = !!progress?.gpFileId;
  // A song with a tab opens on the tab; the choice is one press away either way.
  const [mode, setMode] = useState<Mode>(hasGpFile ? "tab" : "free");
  // Saved by the desktop app, which keeps GP files on that computer only.
  const isDesktopOnlyGpFile = isLocalGpFileId(progress?.gpFileId);
  const isGpFileElsewhere = isDesktopOnlyGpFile && !isLocalGpLibraryAvailable();
  const arrangementQuery = arrangement ? `?arrangement=${arrangement}` : "";
  const needsTab = mode === "tab" && !hasGpFile;

  const handleStart = () => {
    if (needsTab) {
      setPhase("attach");
      return;
    }
    onClose();
    router.push(`${mode === "tab" ? "/songs/practice" : "/timer/song"}/${song.id}${arrangementQuery}`);
  };

  // Practice that already happened away from the app still belongs in the log —
  // the report form takes the song prefilled, so only the time is left to fill in.
  const handleManualLog = () => {
    onClose();
    router.push({
      pathname: "/report",
      query: {
        songId: song.id,
        songTitle: song.title,
        songArtist: song.artist,
        ...(arrangement && { arrangement }),
        returnTo: router.asPath,
      },
    });
  };

  const handleDetach = async () => {
    setIsDetaching(true);
    try {
      await onDetachGpFile(song.id);
      toast.success(t("picker.detached"));
    } catch {
      toast.error(t("picker.detach_error"));
    } finally {
      setIsDetaching(false);
    }
  };

  const handleFileAttached = async (gpFileId: string, gpFileName: string) => {
    await onAttachGpFile(song.id, gpFileId, gpFileName);
    // A song package's tab brings its own recording: put it under the tab,
    // already lined up — the song plays the tab's recording. Without it the
    // tab still plays, so a recording that cannot be placed does not stop the
    // attach.
    if (isSongPackTab(gpFileName)) {
      try {
        const url = await resolveUserGpFileUrl(userId, gpFileId);
        if (url) await ensureSongPackRecording(await fetchGpFileAsFile(url, gpFileName), tabBackingKey(gpFileId));
      } catch {
        // The tab is attached; the recording can still be added by hand.
      }
    }
    toast.success(t("picker.attached"));
    onClose();
    router.push(`/songs/practice/${song.id}${arrangementQuery}`);
  };

  if (phase === "attach") {
    return (
      <TabAttachDialog
        song={song}
        userId={userId}
        onAttached={handleFileAttached}
        onBack={() => setPhase("pick")}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='gap-8 bg-zinc-950 sm:max-w-4xl sm:gap-10 sm:p-10'>
        <div className='flex items-center gap-4 pr-12'>
          <SongThumb coverUrl={song.coverUrl} />
          <div className='min-w-0'>
            <DialogTitle className='truncate text-xl font-bold text-white'>{song.title}</DialogTitle>
            <p className='truncate text-sm text-zinc-400'>{song.artist}</p>
          </div>
        </div>

        <div className='space-y-3'>
          <p className='text-sm font-semibold text-zinc-300'>{t("picker.which_part")}</p>
          <PartKeys value={arrangement} onChange={setArrangement} label={t("picker.which_part")} />
        </div>

        <div className='space-y-3'>
          <p className='text-sm font-semibold text-zinc-300'>{t("picker.how_practice")}</p>
          <div role='radiogroup' aria-label={t("picker.how_practice")} className='grid gap-3 sm:grid-cols-2 sm:gap-4'>
            <ModeTile
              selected={mode === "tab"}
              onSelect={() => setMode("tab")}
              title={t("picker.tab_practice")}
              hint={t("picker.tab_practice_hint")}>
              <TabPreview emptyLabel={hasGpFile ? undefined : t("picker.no_tab")} />
            </ModeTile>
            <ModeTile
              selected={mode === "free"}
              onSelect={() => setMode("free")}
              title={t("picker.free_practice")}
              hint={t("picker.free_practice_hint")}>
              <VideoPreview />
            </ModeTile>
          </div>
        </div>

        {/* The attached tab only matters once the tab is what gets played. */}
        {hasGpFile && mode === "tab" && (
          <div className='flex flex-wrap items-center gap-3 rounded-lg bg-zinc-800/40 py-3 pl-4 pr-3'>
            <div className='flex min-w-0 flex-1 basis-48 items-center gap-2.5'>
              {isDesktopOnlyGpFile ? (
                <Monitor className='h-4 w-4 shrink-0 text-amber-300/90' />
              ) : (
                <FileMusic className='h-4 w-4 shrink-0 text-zinc-400' />
              )}
              <div className='min-w-0'>
                <p className='truncate text-sm font-semibold text-zinc-200'>{progress?.gpFileName}</p>
                {isGpFileElsewhere && (
                  <p className='text-xs text-amber-300/90'>{t("picker.desktop_only_missing")}</p>
                )}
              </div>
            </div>
            <Button variant='subtle' size='sm' onClick={() => setPhase("attach")}>
              {t("picker.change_tab")}
            </Button>
            <Button
              variant='subtle'
              size='icon-sm'
              aria-label={t("picker.detach")}
              title={t("picker.detach")}
              onClick={handleDetach}
              loading={isDetaching}>
              {!isDetaching && <Link2Off />}
            </Button>
          </div>
        )}

        <div className='flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between'>
          {/* Manual log — for practice that happened outside the app */}
          <Button variant='ghost' size='lg' className='px-5' onClick={handleManualLog}>
            <NotebookPen />
            {t("picker.log_by_hand")}
          </Button>
          <Button size='lg' className='sm:min-w-48' onClick={handleStart}>
            {needsTab ? t("picker.add_tab") : t("picker.start")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
