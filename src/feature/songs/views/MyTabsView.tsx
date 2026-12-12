import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Input } from "assets/components/ui/input";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT, PageShell } from "components/PageShell/PageShell";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { getBackingTrackApi, isDesktopBackingAvailable } from "feature/backingTrack/services/backingTrackBridge";
import { tabBackingKey } from "feature/backingTrack/utils/tabBackingKey";
import type {
  Exercise,
  ExercisePlan,
} from "feature/exercisePlan/types/exercise.types";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { PremiumFeaturePreview } from "feature/premium/components/PremiumFeaturePreview";
import { useSessionEntryGate } from "feature/sessionEntry/useSessionEntryGate";
import {
  ARRANGEMENT_AUDIO_EXTENSIONS,
  hasArrangementXml,
  importArrangement,
  isArrangementImportAvailable,
} from "feature/songPack/services/arrangementImport";
import { ensureSongPackRecording } from "feature/songPack/services/songPackBridge";
import { ARRANGEMENT_XML_EXTENSION } from "feature/songPack/utils/arrangementXml";
import { isSongPackTab } from "feature/songPack/utils/songPackFiles";
import { SongThumb } from "feature/songs/components/SongRow/SongRow";
import { LinkTabFolderDialog } from "feature/songs/components/TabFolders/LinkTabFolderDialog";
import { DESKTOP_APP_PAGE, TabUploadGuide } from "feature/songs/components/TabUploadGuide/TabUploadGuide";
import {
  GP_EXTENSIONS,
  isGpFile,
  type ParsedGp,
} from "feature/songs/services/gp5Parser.service";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { readTabParts, rememberTabParts } from "feature/songs/services/tabPartsCache";
import {
  deleteUserGpFile,
  fetchGpFileAsFile,
  getTabFoldersApi,
  getUserGpFiles,
  getUserGpLibrary,
  isLocalGpLibraryAvailable,
  isTabFolderLibraryAvailable,
  MAX_GP_FILE_SIZE_BYTES,
  MAX_USER_GP_FILES,
  moveUserGpFile,
  saveUserGpFile,
  type UserGpFile,
} from "feature/songs/services/userGpFiles.service";
import {
  createGpFolder,
  deleteGpFolder,
  getFolderDepth,
  getUserGpFolders,
  type GpFolder,
  MAX_FOLDER_DEPTH,
} from "feature/songs/services/userGpFolders.service";
import { getAllUserSongProgress } from "feature/songs/services/userSongProgress.service";
import { splitTabName, type TabPart, visibleParts } from "feature/songs/utils/tabFileCard.utils";
import {
  childFolders,
  compareTabNames,
  dirTrail,
  filesInDir,
  folderTrailNames,
  matchesTabQuery,
} from "feature/songs/utils/tabFolderTree";
import { PinToSongDialog } from "feature/tabSync/components/PinToSongDialog";
import { readTabRecordingStatus } from "feature/tabSync/services/tabSyncStore";
import { selectUserAuth, selectUserInfo } from "feature/user/store/userSlice";
import { doc, getDoc } from "firebase/firestore";
import { useTranslation } from "hooks/useTranslation";
import { useIntlLocale } from "lib/i18n/dateLocale";
import type { Translate } from "lib/i18n/translate";
import { translateOr } from "lib/i18n/translate";
import { Gauge, Music } from "lucide-react";
import {
  AudioLines,
  ChevronRight,
  Clock,
  Drum,
  ExternalLink,
  FileMusic,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  HardDrive,
  Infinity,
  Loader2,
  Monitor,
  MoreHorizontal,
  Music2,
  Pin,
  Play,
  Plus,
  Search,
  Trash2,
  Unlink,
  Upload,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAppSelector } from "store/hooks";
import type { LinkedTabFolder, TabFolderScan } from "types/tabFolders";
import { readDroppedFiles } from "utils/droppedFiles";
import { db } from "utils/firebase/client/firebase.utils";

interface LinkedSong {
  songId: string;
  title: string;
  artist: string;
  coverUrl?: string;
}

interface StagedFile {
  gpFile: UserGpFile;
  rawFile: File;
  parsed: ParsedGp;
  selectedTrackIndex: number;
}

interface SessionConfig {
  freeMode: boolean;
  timeInMinutes: number;
}

interface UploadQueueItem {
  id: string;
  name: string;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
}

const TIME_PRESETS = [5, 10, 15, 20, 30];

/** Custom DataTransfer type used to drag a file row onto a folder card/breadcrumb to move it. */
const DRAG_FILE_MIME = "application/x-gp-file-id";

/** Search results drawn at once; the count above them says how many there are. */
const SEARCH_LIMIT = 100;

/** The player's words for an error electron/tabFolderStore.js threw by code. */
const tabFolderErrorKey = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("too-many-files")) return "gp.link_problem_too_many";
  if (message.includes("already-linked")) return "gp.link_problem_already_linked";
  if (message.includes("inside-linked")) return "gp.link_problem_inside_linked";
  if (message.includes("holds-linked")) return "gp.link_problem_holds_linked";
  return "gp.link_failed";
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(date: Date, locale?: string): string {
  return date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function TrackTypeIcon({ type }: { type: string }) {
  if (type === "drums") return <Drum className="h-3 w-3" />;
  if (type === "bass") return <span className="text-[10px] font-black">𝄢</span>;
  return <Music className="h-3 w-3" />;
}

function buildExercise(
  fileName: string,
  tempo: number,
  trackName: string,
  t?: Translate,
): Exercise {
  const title = trackName
    ? `${fileName.replace(/\.gp\w*$/i, "")} - ${trackName}`
    : fileName.replace(/\.gp\w*$/i, "");
  return {
    id: `custom-${Date.now()}`,
    title,
    description: translateOr(
      t,
      "library:gp.exercise_description",
      "Custom practice session imported at {{tempo}} BPM",
      { tempo },
    ),
    difficulty: "medium",
    category: "mixed",
    timeInMinutes: 10,
    instructions: [
      translateOr(
        t,
        "library:gp.exercise_instruction",
        "Practice this imported tablature at your own pace.",
      ),
    ],
    tips: [
      translateOr(t, "library:gp.exercise_tip_slow", "Slow down if you make mistakes."),
      translateOr(t, "library:gp.exercise_tip_clean", "Focus on clean notes."),
    ],
    metronomeSpeed: { min: 40, max: 240, recommended: tempo },
    relatedSkills: [],
  };
}

const noopSubscribe = () => () => {};

/** Flattens folders into a move-target list: top-level folders followed by their direct subfolders. */
function flattenFoldersForMove(folders: GpFolder[]): { folder: GpFolder; depth: number }[] {
  const roots = folders.filter((f) => !f.parentId);
  const result: { folder: GpFolder; depth: number }[] = [];
  roots.forEach((root) => {
    result.push({ folder: root, depth: 1 });
    folders
      .filter((f) => f.parentId === root.id)
      .forEach((child) => result.push({ folder: child, depth: 2 }));
  });
  return result;
}

interface MyTabsViewProps {
  /**
   * The page's header, drawn by whoever hosts this view (the shelf: hero +
   * the Tabs / Courses switch). It gets the upload action for its button. The
   * view keeps the header itself because it can take over the whole page: an
   * open practice session replaces everything, header included.
   */
  renderHeader: (openUpload: () => void) => ReactNode;
}

/** The player's tab files: upload, folders, a recording per tab, and practice. */
export const MyTabsView = ({ renderHeader }: MyTabsViewProps) => {
  const userId = useAppSelector(selectUserAuth);
  const { t } = useTranslation("library");
  const intlLocale = useIntlLocale();
  const userInfo = useAppSelector(selectUserInfo);
  const isPremium = userInfo?.role === "pro" || userInfo?.role === "master" || userInfo?.role === "admin";
  const router = useRouter();
  const queryClient = useQueryClient();
  // The desktop app saves files on this computer: no size or count cap. Read
  // after hydration so the server-rendered markup (always "cloud") matches.
  const isLocalLibrary = useSyncExternalStore(noopSubscribe, isLocalGpLibraryAvailable, () => false);
  // The desktop also takes a song's arrangement XMLs with its recording.
  const takesArrangements = useSyncExternalStore(noopSubscribe, isArrangementImportAvailable, () => false);
  // Recordings and their sync live in the desktop app (see feature/tabSync).
  const hasRecordings = useSyncExternalStore(noopSubscribe, isDesktopBackingAvailable, () => false);
  // "Practice now" from the sync tool comes back here with the tab to open.
  const [practiceRequest] = useState(() => (typeof router.query.practice === "string" ? router.query.practice : null));
  const uploadAccept = (
    takesArrangements
      ? [...GP_EXTENSIONS, ARRANGEMENT_XML_EXTENSION, ...ARRANGEMENT_AUDIO_EXTENSIONS]
      : [...GP_EXTENSIONS]
  ).join(",");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<UserGpFile[]>([]);
  const [folders, setFolders] = useState<GpFolder[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [linkedSongs, setLinkedSongs] = useState<Record<string, LinkedSong[]>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedFile | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configFreeMode, setConfigFreeMode] = useState(false);
  const [configTimeMinutes, setConfigTimeMinutes] = useState(10);
  const [sessionPlan, setSessionPlan] = useState<ExercisePlan | null>(null);
  const [sessionRawFile, setSessionRawFile] = useState<File | null>(null);
  const [sessionFreeMode, setSessionFreeMode] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [showUploadGuide, setShowUploadGuide] = useState(false);
  const [showNewFolderDialog, setShowNewFolderDialog] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [dragOverRoot, setDragOverRoot] = useState(false);
  // Folders of the player's own (a "Transcriptions" folder Guitar Pro reads
  // too), linked in the desktop app and read where they are.
  const takesTabFolders = useSyncExternalStore(noopSubscribe, isTabFolderLibraryAvailable, () => false);
  const [linkedFolders, setLinkedFolders] = useState<LinkedTabFolder[]>([]);
  const [openFolder, setOpenFolder] = useState<{ id: string; dir: string } | null>(null);
  const [justLinkedId, setJustLinkedId] = useState<string | null>(null);
  const [folderScan, setFolderScan] = useState<TabFolderScan | null>(null);
  const [isLinkingFolder, setIsLinkingFolder] = useState(false);
  const [pinTarget, setPinTarget] = useState<UserGpFile | null>(null);
  const [query, setQuery] = useState("");

  const loadForPractice = useCallback(
    async (file: UserGpFile) => {
      setLoadingFileId(file.id);
      setStaged(null);
      try {
        const rawFile = await fetchGpFileAsFile(file.downloadUrl, file.name);
        const parsed = await parseTabFile(rawFile);
        const parts = rememberTabParts(file.id, parsed);
        queryClient.setQueriesData<Record<string, TabPart[]>>({ queryKey: ["tab-parts"] }, (prev) =>
          prev ? { ...prev, [file.id]: parts } : prev,
        );
        setStaged({ gpFile: file, rawFile, parsed, selectedTrackIndex: 0 });
        setShowConfigModal(true);
      } catch {
        toast.error(t("gp.load_failed"));
      } finally {
        setLoadingFileId(null);
      }
    },
    [t, queryClient],
  );

  useEffect(() => {
    if (!userId) return;

    const load = async () => {
      setIsLoading(true);
      try {
        const [library, gpFolders, progress] = await Promise.all([
          getUserGpLibrary(userId),
          getUserGpFolders(userId),
          getAllUserSongProgress(userId),
        ]);
        const gpFiles = library.files;
        setFiles(gpFiles);
        setLinkedFolders(library.linkedFolders);
        setFolders(gpFolders);
        const requested = practiceRequest ? gpFiles.find((file) => file.id === practiceRequest) : undefined;
        if (requested) void loadForPractice(requested);

        const linked = progress.filter((p) => p.gpFileId);
        const gpToSongs: Record<string, LinkedSong[]> = {};

        await Promise.all(
          linked.map(async (p) => {
            const songSnap = await getDoc(doc(db, "songs", p.songId));
            if (songSnap.exists()) {
              const data = songSnap.data();
              if (!gpToSongs[p.gpFileId!]) gpToSongs[p.gpFileId!] = [];
              gpToSongs[p.gpFileId!].push({
                songId: p.songId,
                title: data.title,
                artist: data.artist,
                coverUrl: data.coverUrl,
              });
            }
          })
        );
        setLinkedSongs(gpToSongs);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [userId, practiceRequest, loadForPractice]);

  // Which tabs have a recording on this computer, and whether it is synced.
  const fileIdsKey = files.map((file) => file.id).join("|");
  const { data: recordingStatus } = useQuery({
    queryKey: ["tab-recording-status", fileIdsKey],
    queryFn: () => readTabRecordingStatus(files),
    enabled: hasRecordings && !!fileIdsKey,
    staleTime: 0,
  });
  // The parts inside each tab (Lead, Rhythm, Bass…), remembered on this device.
  const { data: tabParts } = useQuery({
    queryKey: ["tab-parts", fileIdsKey],
    queryFn: () => readTabParts(files),
    enabled: !!fileIdsKey,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const currentFolder = useMemo(
    () => folders.find((f) => f.id === currentFolderId) ?? null,
    [folders, currentFolderId]
  );
  const currentDepth = currentFolder ? getFolderDepth(currentFolder, folders) : 0;
  const canCreateFolderHere = currentDepth < MAX_FOLDER_DEPTH;

  const breadcrumbTrail = useMemo(() => {
    const trail: GpFolder[] = [];
    let cursor = currentFolder;
    while (cursor) {
      trail.unshift(cursor);
      cursor = folders.find((f) => f.id === cursor!.parentId) ?? null;
    }
    return trail;
  }, [currentFolder, folders]);

  // A desktop-only file can outlive its folder: on the web the folder looks empty
  // and can be deleted. Such files fall back to the root instead of vanishing.
  const folderOf = (file: UserGpFile) =>
    file.folderId && folders.some((f) => f.id === file.folderId) ? file.folderId : null;
  // Tabs of a linked folder show only inside it, in the folders they have on disk.
  const shelfFiles = files.filter((f) => f.location !== "folder");
  const visibleFolders = folders.filter((f) => (f.parentId ?? null) === currentFolderId);
  const visibleFiles = shelfFiles.filter((f) => folderOf(f) === currentFolderId);
  const moveTargets = useMemo(() => flattenFoldersForMove(folders), [folders]);
  const showsLinkedFolders = !currentFolder && linkedFolders.length > 0;

  // Inside a linked folder (null once it is unlinked or its disk is gone).
  const openLinked = linkedFolders.find((f) => f.id === openFolder?.id && f.available) ?? null;
  const openDir = openLinked ? (openFolder?.dir ?? "") : "";
  const linkedSubfolders = openLinked ? childFolders(files, openLinked.id, openDir) : [];
  const linkedFiles = openLinked ? filesInDir(files, openLinked.id, openDir) : [];

  // Search runs over every tab, wherever it sits, and says where that is.
  const needle = query.trim();
  const pathOf = (file: UserGpFile): string[] => {
    if (file.tabFolder) {
      const linked = linkedFolders.find((f) => f.id === file.tabFolder?.folderId);
      return [linked?.name ?? "", ...dirTrail(file.tabFolder.dir).map((step) => step.name)].filter(Boolean);
    }
    return folderTrailNames(folderOf(file), folders);
  };
  const searchResults = needle
    ? files
        .map((file) => ({ file, path: pathOf(file) }))
        .filter(({ file, path }) => matchesTabQuery(`${file.name} ${path.join(" ")}`, needle))
        .sort((a, b) => compareTabNames(a.file, b.file))
    : [];

  const goToRoot = () => {
    setCurrentFolderId(null);
    setOpenFolder(null);
  };
  // Only cloud files count towards the cap, and the desktop never adds any.
  const cloudFileCount = files.filter((f) => f.location === "cloud").length;
  const atFileCap = !isLocalLibrary && cloudFileCount >= MAX_USER_GP_FILES;

  const openFilePicker = () => {
    if (atFileCap) {
      toast.error(
        t("gp.limit_reached", { max: MAX_USER_GP_FILES }),
      );
      return;
    }
    setShowUploadGuide(true);
  };

  const chooseFiles = () => {
    // Opened from the click itself, or the browser blocks the picker.
    fileInputRef.current?.click();
    setShowUploadGuide(false);
  };

  const handleLoadForPractice = (file: UserGpFile) => void loadForPractice(file);

  // ── Linked folders ─────────────────────────────────────────────────────────
  const reloadLibrary = async () => {
    if (!userId) return;
    const library = await getUserGpLibrary(userId);
    setFiles(library.files);
    setLinkedFolders(library.linkedFolders);
  };

  const pickTabFolder = async () => {
    const api = getTabFoldersApi();
    if (!api) return;
    try {
      const scan = await api.pickFolder();
      if (scan) setFolderScan(scan);
    } catch (error) {
      toast.error(t(tabFolderErrorKey(error)));
    }
  };

  const linkScannedFolder = async () => {
    const api = getTabFoldersApi();
    if (!api || !folderScan) return;
    setIsLinkingFolder(true);
    try {
      const linked = await api.addScanned(folderScan.scanId);
      await reloadLibrary();
      setFolderScan(null);
      setJustLinkedId(linked.id);
      toast.success(t("gp.folder_linked", { name: linked.name, count: linked.tabCount }));
    } catch (error) {
      toast.error(t(tabFolderErrorKey(error)));
    } finally {
      setIsLinkingFolder(false);
    }
  };

  const unlinkFolder = async (folder: LinkedTabFolder) => {
    const api = getTabFoldersApi();
    if (!api) return;
    try {
      await api.remove(folder.id);
      if (openFolder?.id === folder.id) setOpenFolder(null);
      await reloadLibrary();
      toast.success(t("gp.folder_unlinked", { name: folder.name }));
    } catch {
      toast.error(t("gp.unlink_failed"));
    }
  };

  const showLinkedFolder = async (folder: LinkedTabFolder) => {
    const shown = await getTabFoldersApi()?.showFolder(folder.id).catch(() => false);
    if (!shown) toast.error(t("gp.link_folder_missing"));
  };

  /** "Open in Guitar Pro": the system's app for the file, to edit it there. */
  const openInEditor = async (file: UserGpFile) => {
    const opened = await getTabFoldersApi()?.openFile(file.id).catch(() => false);
    if (!opened) toast.error(t("gp.open_failed"));
  };

  const showFileInFolder = async (file: UserGpFile) => {
    const shown = await getTabFoldersApi()?.showFile(file.id).catch(() => false);
    if (!shown) toast.error(t("gp.file_missing"));
  };

  // A song has one tab: pinning moves the song to this one.
  const handlePinned = (file: UserGpFile, song: { id: string; title: string; artist: string; coverUrl?: string }) => {
    setLinkedSongs((prev) => {
      const next: Record<string, LinkedSong[]> = {};
      for (const [fileId, songs] of Object.entries(prev)) {
        next[fileId] = songs.filter((entry) => entry.songId !== song.id);
      }
      next[file.id] = [
        ...(next[file.id] ?? []),
        { songId: song.id, title: song.title, artist: song.artist, coverUrl: song.coverUrl },
      ];
      return next;
    });
  };

  const handleTrackSelect = (index: number) => {
    if (!staged) return;
    setStaged({ ...staged, selectedTrackIndex: index });
  };

  const startSession = (config: SessionConfig) => {
    if (!staged) return;
    setIsStarting(true);

    setTimeout(async () => {
      const { parsed, rawFile, gpFile, selectedTrackIndex } = staged;
      // The tab keeps its own recording here, no song needed. One that came
      // with its recording gets it lined up the first time it is opened.
      const backingKey = tabBackingKey(gpFile.id);
      if (isSongPackTab(rawFile.name)) await ensureSongPackRecording(rawFile, backingKey).catch(() => false);
      const trackName = parsed.tracks[selectedTrackIndex].name;
      const exercise = buildExercise(gpFile.name, parsed.tempo, trackName, t);
      exercise.timeInMinutes = config.freeMode ? 999 : config.timeInMinutes;
      const plan: ExercisePlan = {
        id: "quick_session_" + Date.now(),
        title: t("gp.quick_practice", { title: exercise.title }),
        difficulty: "medium",
        description: t("gp.temp_plan"),
        category: "mixed",
        exercises: [exercise],
        userId: "system",
        image: null,
        tabBackingKey: backingKey,
      };
      setSessionFreeMode(config.freeMode);
      setSessionPlan(plan);
      setSessionRawFile(rawFile);
      setShowConfigModal(false);
      setIsStarting(false);
    }, 100);
  };

  // The next step a new tab offers: its recording where the app keeps recordings,
  // otherwise straight into practice.
  const addRecordingAction = (file: Pick<UserGpFile, "id">) => ({
    label: t("gp.add_backing_track"),
    onClick: () => void router.push(`/gp-tabs/sync/${encodeURIComponent(file.id)}`),
  });
  const practiceAction = (file: UserGpFile) => ({
    label: t("gp.toast_practice"),
    onClick: () => void loadForPractice(file),
  });

  // A song's arrangement XMLs and its recording, dropped together or as their
  // folder, become one tab with its recording, kept on this computer.
  const handleArrangementImport = async (incoming: File[]) => {
    if (!userId) return;
    try {
      const { file, audioMissing } = await importArrangement(incoming, { folderId: currentFolderId });
      const refreshed = await getUserGpFiles(userId);
      setFiles(refreshed);
      const { title } = splitTabName(file.name);
      const saved = refreshed.find((entry) => entry.id === file.id);
      if (audioMissing) toast.warning(t("gp.added_no_recording"), { action: addRecordingAction(file) });
      else toast.success(t("gp.added_with_recording", { name: title }), saved ? { action: practiceAction(saved) } : undefined);
    } catch {
      toast.error(t("songs:import_tab.arrangement_error"));
    }
  };

  const handleFilesSelected = async (dropped: File[]) => {
    if (!userId || dropped.length === 0) return;
    if (takesArrangements && hasArrangementXml(dropped)) {
      await handleArrangementImport(dropped);
      return;
    }

    // A tab with its recording only opens in the desktop app: say so once,
    // instead of listing its XML and audio files as unsupported.
    let incoming = dropped;
    if (hasArrangementXml(dropped)) {
      toast.error(t("gp.xml_desktop_only"), {
        action: { label: t("gp.get_app"), onClick: () => void router.push(DESKTOP_APP_PAGE) },
      });
      incoming = dropped.filter((file) => isGpFile(file.name));
      if (incoming.length === 0) return;
    }

    const validFiles: File[] = [];
    const invalidNames: string[] = [];
    const oversizedNames: string[] = [];
    incoming.forEach((file) => {
      if (!isGpFile(file.name)) {
        invalidNames.push(file.name);
      } else if (!isLocalLibrary && file.size > MAX_GP_FILE_SIZE_BYTES) {
        oversizedNames.push(file.name);
      } else {
        validFiles.push(file);
      }
    });

    if (invalidNames.length > 0) {
      toast.error(
        t("gp.unsupported", {
          names: invalidNames.join(", "),
          supported: GP_EXTENSIONS.join(", "),
        }),
      );
    }
    if (oversizedNames.length > 0) {
      toast.error(
        t("gp.too_large", {
          max: formatSize(MAX_GP_FILE_SIZE_BYTES),
          names: oversizedNames.join(", "),
        }),
      );
    }
    if (validFiles.length === 0) return;

    const remainingSlots = isLocalLibrary
      ? validFiles.length
      : MAX_USER_GP_FILES - cloudFileCount;
    if (remainingSlots <= 0) {
      toast.error(
        t("gp.limit_reached", { max: MAX_USER_GP_FILES }),
      );
      return;
    }

    const toUpload = validFiles.slice(0, remainingSlots);
    if (validFiles.length > toUpload.length) {
      toast.warning(
        t("gp.partial_upload", {
          uploaded: toUpload.length,
          total: validFiles.length,
          max: MAX_USER_GP_FILES,
        }),
      );
    }

    setIsUploading(true);
    setUploadQueue(
      toUpload.map((file, i) => ({
        id: `${Date.now()}-${i}`,
        name: file.name,
        status: "pending" as const,
        progress: 0,
      }))
    );

    const uploaded: UserGpFile[] = [];
    for (let i = 0; i < toUpload.length; i++) {
      const file = toUpload[i];
      setUploadQueue((prev) =>
        prev.map((item, idx) => (idx === i ? { ...item, status: "uploading" } : item))
      );
      try {
        const uploadedFile = await saveUserGpFile(userId, file, {
          folderId: currentFolderId,
          onProgress: ({ progress }) =>
            setUploadQueue((prev) =>
              prev.map((item, idx) => (idx === i ? { ...item, progress } : item))
            ),
        });
        uploaded.push(uploadedFile);
        await parseTabFile(file)
          .then((parsed) => rememberTabParts(uploadedFile.id, parsed))
          .catch(() => null);
        setUploadQueue((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: "done", progress: 100 } : item))
        );
      } catch {
        setUploadQueue((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: "error" } : item))
        );
      }
    }

    if (uploaded.length > 0) {
      setFiles((prev) => [...uploaded, ...prev]);
      if (uploaded.length === 1) {
        const [file] = uploaded;
        toast.success(t("gp.added", { name: splitTabName(file.name).title }), {
          action: hasRecordings ? addRecordingAction(file) : practiceAction(file),
        });
      } else {
        toast.success(t("gp.uploaded_many", { count: uploaded.length }));
      }
    }
    if (uploaded.length < toUpload.length) {
      toast.error(t("gp.upload_failed"));
    }

    setIsUploading(false);
    setUploadQueue([]);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length > 0) handleFilesSelected(selected);
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDraggingOver(false);
    // Internal file-row drag (move to folder) — not an OS file upload.
    if (e.dataTransfer.types.includes(DRAG_FILE_MIME)) return;
    e.preventDefault();
    // Folders are opened, so a song's whole folder can be dropped at once.
    void readDroppedFiles(e.dataTransfer).then((dropped) => {
      if (dropped.length > 0) handleFilesSelected(dropped);
    });
  };

  const handleDelete = async (file: UserGpFile) => {
    if (!userId) return;
    setDeletingId(file.id);
    if (staged?.gpFile.id === file.id) setStaged(null);
    try {
      await deleteUserGpFile(userId, file);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      // How its recording lined up goes with it; the recording itself stays
      // in the backing tracks, where a song may still use it.
      getBackingTrackApi()?.clearAssignment(tabBackingKey(file.id)).catch(() => {});
      toast.success(t("gp.deleted", { name: file.name }));
    } catch {
      toast.error(t("gp.delete_failed"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveFile = async (file: UserGpFile, folderId: string | null) => {
    if (!userId || folderOf(file) === folderId) return;
    try {
      await moveUserGpFile(userId, file, folderId);
      setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, folderId } : f)));
      toast.success(t("gp.moved", { name: file.name }));
    } catch {
      toast.error(t("gp.move_failed"));
    }
  };

  /** Drag & drop handlers so a file row can be dropped onto a folder card/breadcrumb to move it. */
  const makeFolderDropHandlers = (targetFolderId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_FILE_MIME)) return;
      e.preventDefault();
      e.stopPropagation();
      if (targetFolderId === null) setDragOverRoot(true);
      else setDragOverFolderId(targetFolderId);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget !== e.target) return;
      if (targetFolderId === null) setDragOverRoot(false);
      else setDragOverFolderId((id) => (id === targetFolderId ? null : id));
    },
    onDrop: (e: React.DragEvent) => {
      const fileId = e.dataTransfer.getData(DRAG_FILE_MIME);
      setDragOverRoot(false);
      setDragOverFolderId(null);
      if (!fileId) return;
      e.preventDefault();
      e.stopPropagation();
      const draggedFile = files.find((f) => f.id === fileId);
      if (draggedFile) handleMoveFile(draggedFile, targetFolderId);
    },
  });

  const handleCreateFolder = async () => {
    if (!userId) return;
    const name = newFolderName.trim();
    if (!name) return;
    setIsCreatingFolder(true);
    try {
      const folder = await createGpFolder(userId, name, currentFolderId);
      setFolders((prev) => [...prev, folder]);
      toast.success(t("gp.folder_created", { name }));
      setShowNewFolderDialog(false);
      setNewFolderName("");
    } catch {
      toast.error(t("gp.folder_create_failed"));
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleDeleteFolder = async (folder: GpFolder) => {
    if (!userId) return;
    const hasChildren =
      folders.some((f) => f.parentId === folder.id) ||
      files.some((f) => f.folderId === folder.id);
    if (hasChildren) {
      toast.error(t("gp.folder_not_empty"));
      return;
    }
    setDeletingFolderId(folder.id);
    try {
      await deleteGpFolder(userId, folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      toast.success(t("gp.folder_deleted", { name: folder.name }));
    } catch {
      toast.error(t("gp.folder_delete_failed"));
    } finally {
      setDeletingFolderId(null);
    }
  };

  // One tab in the list. With `path` it says where the tab sits instead of its
  // size and date: search results come from every folder at once.
  const renderFileRow = (file: UserGpFile, path?: string[]) => {
    const { title, artist } = splitTabName(file.name);
    const fileParts = tabParts?.[file.id] ?? [];
    const { shown: shownParts, hidden: hiddenParts } = visibleParts(fileParts);
    const hasBacking = !!recordingStatus?.[file.id];
    const linked = linkedSongs[file.id] ?? [];
    const isDeleting = deletingId === file.id;
    const isThisLoading = loadingFileId === file.id;
    // A linked folder's tab is the player's own file: arranged and deleted on disk.
    const inLinkedFolder = file.location === "folder";
    const canDrag = folders.length > 0 && !inLinkedFolder;

    return (
      <div
        key={file.id}
        draggable={canDrag}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_FILE_MIME, file.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="rounded-lg bg-zinc-800/40 p-5 transition-colors hover:bg-zinc-700/40"
      >
        <div className="flex flex-wrap items-center gap-4 sm:flex-nowrap">
          {/* Drag handle */}
          {canDrag && (
            <GripVertical className="h-4 w-4 flex-shrink-0 cursor-grab text-zinc-600" />
          )}

          {/* Icon */}
          <SongThumb
            size="sm"
            coverUrl={linked[0]?.coverUrl}
            alt={linked[0]?.title}
            fallbackIcon={FileMusic}
          />

          {/* Info */}
          <div className="min-w-0 flex-1">
            <p
              title={file.name}
              className="truncate text-base font-semibold leading-snug tracking-tight text-white">
              {title}
            </p>
            {(artist || file.location === "local") && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-normal text-zinc-400">
                {artist && <span className="min-w-0 truncate">{artist}</span>}
                {artist && file.location === "local" && <span className="text-zinc-600">·</span>}
                {file.location === "local" && (
                  <span
                    title={t("gp.desktop_only_hint")}
                    className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                    <Monitor className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    {t("gp.desktop_only")}
                  </span>
                )}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs tabular-nums text-zinc-500">
              {shownParts.length > 0 && (
                <span
                  title={fileParts.map((part) => part.name).join(", ")}
                  className="inline-flex flex-wrap items-center gap-1.5">
                  {shownParts.map((part, index) => (
                    <Chip
                      key={`${part.name}-${index}`}
                      size="sm"
                      color="gray"
                      className="bg-zinc-700/50 font-medium hover:bg-zinc-700/50">
                      {part.name}
                    </Chip>
                  ))}
                  {hiddenParts > 0 && <span>+{hiddenParts}</span>}
                </span>
              )}
              {path ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-zinc-400">
                  {inLinkedFolder ? (
                    <HardDrive className="h-3 w-3 flex-shrink-0" />
                  ) : (
                    <Folder className="h-3 w-3 flex-shrink-0" />
                  )}
                  <span className="truncate">{path.length > 0 ? path.join(" › ") : t("gp.all_files")}</span>
                </span>
              ) : (
                <span>
                  {formatSize(file.size)} · {formatDate(file.uploadedAt, intlLocale)}
                </span>
              )}
              {linked.map((song) => (
                <Link
                  key={song.songId}
                  href={`/songs/practice/${song.songId}`}
                  className="inline-flex min-w-0 items-center gap-1.5 font-medium text-zinc-400 transition-colors hover:text-white">
                  {song.coverUrl ? (
                    <img src={song.coverUrl} alt="" className="h-4 w-4 flex-shrink-0 rounded object-cover" />
                  ) : (
                    <Music2 className="h-3 w-3 flex-shrink-0" />
                  )}
                  <span className="truncate">
                    {song.title} – {song.artist}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex w-full flex-shrink-0 items-center justify-end gap-2.5 sm:w-auto">
            {hasRecordings && (
              <Button
                asChild
                variant='ghost'
                className={cn(
                  "mr-auto justify-start px-3 text-[13px] sm:mr-0 sm:w-48",
                  hasBacking ? "font-medium text-zinc-400" : "text-white",
                )}>
                <Link href={`/gp-tabs/sync/${encodeURIComponent(file.id)}`}>
                  {hasBacking ? <AudioLines className="text-emerald-400" /> : <Plus />}
                  {hasBacking ? t("gp.backing_track") : t("gp.add_backing_track")}
                </Link>
              </Button>
            )}
            {inLinkedFolder ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size='icon'
                    variant='ghost'
                    className="text-zinc-400"
                    aria-label={t("gp.file_actions", { name: file.name })}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {userId && (
                    <DropdownMenuItem onClick={() => setPinTarget(file)}>
                      <Pin />
                      {t("gp.pin_to_song")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => void openInEditor(file)}>
                    <ExternalLink />
                    {t("gp.open_in_editor")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void showFileInFolder(file)}>
                    <FolderOpen />
                    {t("gp.show_in_folder")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size='icon'
                      variant='ghost'
                      disabled={folders.length === 0}
                      className="text-zinc-400"
                      aria-label={t("gp.move_to_folder")}
                    >
                      <FolderOpen />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {folderOf(file) !== null && (
                      <DropdownMenuItem onClick={() => handleMoveFile(file, null)}>
                        {t("gp.all_files_no_folder")}
                      </DropdownMenuItem>
                    )}
                    {moveTargets
                      .filter(({ folder }) => folder.id !== folderOf(file))
                      .map(({ folder, depth }) => (
                        <DropdownMenuItem
                          key={folder.id}
                          onClick={() => handleMoveFile(file, folder.id)}
                        >
                          {depth === 2 ? `↳ ${folder.name}` : folder.name}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  size='icon'
                  variant='ghost'
                  aria-label={t("gp.delete_file", { name: file.name })}
                  onClick={() => handleDelete(file)}
                  disabled={isDeleting || !!loadingFileId}
                  className="text-zinc-400 hover:text-red-400"
                >
                  {isDeleting ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Trash2 />
                  )}
                </Button>
              </>
            )}
            <Button
              type="button"
              size='icon'
              aria-label={t("gp.practice_file", { name: file.name })}
              onClick={() => handleLoadForPractice(file)}
              disabled={!!loadingFileId}
              className="w-11 shrink-0"
            >
              {isThisLoading ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Play className="fill-current" />
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  // ── Practice session fullscreen ──────────────────────────────────────────────
  const sessionOpen = useSessionEntryGate(!!sessionPlan);

  if (sessionPlan && sessionOpen) {
    return (
      <PracticeSession
        plan={sessionPlan}
        rawGpFile={sessionRawFile ?? undefined}
        freeMode={sessionFreeMode}
        onClose={() => {
          setSessionPlan(null);
          setSessionRawFile(null);
        }}
        onFinish={() => {
          setIsFinishing(true);
          router.push("/report");
        }}
        isFinishing={isFinishing}
        autoReport={false}
      />
    );
  }

  // ── Show premium preview for non-premium users ──────────────────────────────
  if (!isPremium) {
    return (
      <PageShell>
      {/* The header stays: it holds the way over to Courses. */}
      {renderHeader(openFilePicker)}
      <PremiumFeaturePreview
        eyebrow="Practice Files"
        title="GP Tabs"
        description="Upload your own Guitar Pro files and practice them with tempo control, track selection, and real-time note detection. Build custom practice sessions from your favorite songs."
        features={[
          {
            icon: <Upload className="h-5 w-5" />,
            label: "Upload Your Files",
            description: "Import any Guitar Pro file (.gp, .gp5) from your collection",
          },
          {
            icon: <Music className="h-5 w-5" />,
            label: "Track Selection",
            description: "Choose which instrument track to practice on",
          },
          {
            icon: <Gauge className="h-5 w-5" />,
            label: "Tempo Control",
            description: "Practice at any speed with custom tempo settings",
          },
          {
            icon: <Zap className="h-5 w-5" />,
            label: "Real-time Detection",
            description: "Get real-time note feedback while practicing",
          },
        ]}
        availableIn="both"
      />
      </PageShell>
    );
  }

  return (
    <PageShell>
      {renderHeader(openFilePicker)}

      <input
        ref={fileInputRef}
        type="file"
        accept={uploadAccept}
        multiple
        className="hidden"
        onChange={handleFileInput}
      />

      <div>

      <div
        className={cn("space-y-4", PAGE_CONTENT)}
        onDragOver={(e) => {
          // Only react to OS file drags — internal file-row drags (move to
          // folder) must not trigger the upload backdrop.
          if (e.dataTransfer.types.includes(DRAG_FILE_MIME)) return;
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingOver(false);
        }}
        onDrop={handleDrop}
      >
        {/* Folder navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <button
              onClick={goToRoot}
              {...makeFolderDropHandlers(null)}
              className={cn(
                "rounded px-1.5 py-0.5 transition-colors hover:text-white",
                currentFolder || openLinked ? "text-zinc-400" : "text-cyan-400",
                dragOverRoot && "bg-cyan-500/10 text-cyan-400"
              )}
            >
              {t("gp.all_files")}
            </button>
            {openLinked &&
              [{ name: openLinked.name, dir: "" }, ...dirTrail(openDir)].map((step) => (
                <span key={step.dir || "/"} className="flex items-center gap-2">
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                  <button
                    onClick={() => setOpenFolder({ id: openLinked.id, dir: step.dir })}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors hover:text-white",
                      step.dir === openDir ? "text-cyan-400" : "text-zinc-400"
                    )}
                  >
                    {step.name}
                  </button>
                </span>
              ))}
            {breadcrumbTrail.map((folder) => (
              <span key={folder.id} className="flex items-center gap-2">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                <button
                  onClick={() => setCurrentFolderId(folder.id)}
                  {...makeFolderDropHandlers(folder.id)}
                  className={cn(
                    "rounded px-1.5 py-0.5 transition-colors hover:text-white",
                    currentFolder?.id === folder.id ? "text-cyan-400" : "text-zinc-400",
                    dragOverFolderId === folder.id && "bg-cyan-500/10 text-cyan-400"
                  )}
                >
                  {folder.name}
                </button>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {openLinked ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <Monitor className="h-3.5 w-3.5 shrink-0" />
                {t("gp.desktop_only")}
              </span>
            ) : (
              <span
                className={cn(
                  "text-xs font-medium",
                  atFileCap ? "text-amber-400" : "text-zinc-400"
                )}
              >
                {isLocalLibrary
                  ? t("gp.quota_desktop", { count: shelfFiles.length })
                  : t("gp.quota", {
                      used: cloudFileCount,
                      max: MAX_USER_GP_FILES,
                      size: formatSize(MAX_GP_FILE_SIZE_BYTES),
                    })}
              </span>
            )}
            {files.length > 0 && (
              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("gp.search_tabs")}
                  aria-label={t("gp.search_tabs")}
                  className="h-9 pl-9"
                />
              </div>
            )}
            {takesTabFolders && !openLinked && !currentFolder && (
              <Button
                onClick={() => void pickTabFolder()}
                variant="ghost"
                className="bg-zinc-800/60 text-zinc-200 hover:bg-zinc-700/60 hover:text-white"
              >
                <HardDrive />
                {t("gp.link_folder")}
              </Button>
            )}
            {canCreateFolderHere && !openLinked && (
              <Button
                onClick={() => setShowNewFolderDialog(true)}
                variant="ghost"
                className="bg-zinc-800/60 text-zinc-200 hover:bg-zinc-700/60 hover:text-white"
              >
                <FolderPlus />
                {t("gp.new_folder")}
              </Button>
            )}
          </div>
        </div>

        {/* Drag & drop overlay hint */}
        {isDraggingOver && (
          <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-3 rounded-lg border border-cyan-500/30 bg-zinc-900 px-10 py-8">
              <Upload className="h-8 w-8 text-cyan-400" />
              <p className="text-sm font-bold text-cyan-400">{t("gp.drop_here")}</p>
            </div>
          </div>
        )}

        {/* Upload progress */}
        {isUploading && (
          <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span className="text-sm font-bold text-cyan-400">
                {t("gp.uploading", {
                  done: uploadQueue.filter((i) => i.status === "done").length,
                  total: uploadQueue.length,
                })}
              </span>
            </div>
            <div className="space-y-2">
              {uploadQueue.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-xs text-zinc-400">{item.name}</span>
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={cn(
                        "h-full transition-all duration-base",
                        item.status === "error"
                          ? "bg-red-500"
                          : "bg-gradient-to-r from-cyan-600 to-cyan-400"
                      )}
                      style={{ width: `${item.status === "error" ? 100 : item.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Folders + file list */}
        {isLoading ? (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only">{t("gp.loading")}</span>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg bg-zinc-800/40 p-4">
                <Skeleton className="h-10 w-10 shrink-0 rounded" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : needle ? (
          // Search: every tab, wherever it sits.
          <div className="space-y-3">
            <p className="text-xs font-medium tabular-nums text-zinc-400">
              {searchResults.length > SEARCH_LIMIT
                ? t("gp.search_more", { shown: SEARCH_LIMIT, count: searchResults.length })
                : t("gp.tabs_count", { count: searchResults.length })}
            </p>
            {searchResults.length === 0 ? (
              <p className="py-12 text-center text-sm text-zinc-400">{t("gp.search_none", { query: needle })}</p>
            ) : (
              searchResults.slice(0, SEARCH_LIMIT).map(({ file, path }) => renderFileRow(file, path))
            )}
          </div>
        ) : openLinked ? (
          // Inside a linked folder: its folders and tabs as they are on disk.
          <div className="space-y-3">
            {linkedSubfolders.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {linkedSubfolders.map((sub) => (
                  <button
                    key={sub.dir}
                    type="button"
                    onClick={() => setOpenFolder({ id: openLinked.id, dir: sub.dir })}
                    className="flex flex-col gap-2 rounded-lg bg-zinc-800/40 p-4 text-left transition-colors hover:bg-zinc-700/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <Folder className="h-8 w-8 text-zinc-400" />
                    <span className="truncate text-sm font-bold text-white">{sub.name}</span>
                    <span className="text-xs text-zinc-400">{t("gp.tabs_count", { count: sub.tabCount })}</span>
                  </button>
                ))}
              </div>
            )}
            {linkedFiles.map((file) => renderFileRow(file))}
            {linkedSubfolders.length === 0 && linkedFiles.length === 0 && (
              <p className="py-12 text-center text-sm text-zinc-400">{t("gp.folder_empty")}</p>
            )}
          </div>
        ) : visibleFolders.length === 0 && visibleFiles.length === 0 && !showsLinkedFolders ? (
          // An empty folder gets a plain icon; an empty library gets Kostek.
          <EmptyState
            mood='wait'
            icon={currentFolder ? <FolderOpen /> : undefined}
            title={currentFolder ? t("gp.folder_empty") : t("gp.no_files")}
            description={
              atFileCap
                ? t("gp.limit_short", { max: MAX_USER_GP_FILES })
                : hasRecordings
                  ? t("gp.empty_hint_desktop")
                  : t("gp.empty_hint")
            }
            action={
              <div className='flex flex-col items-center gap-4'>
                <div className='flex flex-wrap items-center justify-center gap-3'>
                  <Button onClick={openFilePicker} disabled={atFileCap}>
                    <Upload />
                    {t("gp.upload_gp")}
                  </Button>
                  {takesTabFolders && !currentFolder && (
                    <Button variant='ghost' onClick={() => void pickTabFolder()}>
                      <HardDrive />
                      {t("gp.link_folder")}
                    </Button>
                  )}
                </div>
                {/* Playing along with a recording lives in the desktop app: one quiet way there. */}
                {!hasRecordings && !currentFolder && (
                  <Link
                    href={DESKTOP_APP_PAGE}
                    target='_blank'
                    className='text-sm text-zinc-400 underline decoration-zinc-600 underline-offset-4 transition-colors hover:text-white'>
                    {t("gp.empty_desktop_link")}
                  </Link>
                )}
              </div>
            }
          />
        ) : (
          <div className="space-y-3">
            {/* Folders */}
            {(visibleFolders.length > 0 || showsLinkedFolders) && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {/* Linked folders come first: they are the player's own, read from disk. */}
                {showsLinkedFolders &&
                  linkedFolders.map((folder) => (
                    <div
                      key={folder.id}
                      className={cn(
                        "group relative flex flex-col gap-2 rounded-lg bg-zinc-800/40 p-4 transition-colors",
                        folder.available && "cursor-pointer hover:bg-zinc-700/40"
                      )}
                      onClick={() => {
                        if (!folder.available) return;
                        setJustLinkedId(null);
                        setOpenFolder({ id: folder.id, dir: "" });
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <HardDrive className="h-8 w-8 text-zinc-400" />
                        <div className="flex items-center gap-2">
                          {justLinkedId === folder.id && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              {t("gp.folder_new")}
                            </span>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant='ghost'
                                size='icon-sm'
                                aria-label={t("gp.folder_actions", { name: folder.name })}
                                onClick={(e) => e.stopPropagation()}
                                className="text-zinc-400 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                              {folder.available && (
                                <DropdownMenuItem onClick={() => void showLinkedFolder(folder)}>
                                  <FolderOpen />
                                  {t("gp.show_in_folder")}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => void unlinkFolder(folder)}>
                                <Unlink />
                                {t("gp.unlink_folder")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      <p className="text-sm font-bold text-white truncate">{folder.name}</p>
                      <p className={cn("text-xs", folder.available ? "text-zinc-400" : "text-amber-300")}>
                        {folder.available
                          ? [
                              t("gp.tabs_count", { count: folder.tabCount }),
                              folder.folderCount > 0 ? t("gp.folders_count", { count: folder.folderCount }) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : t("gp.link_folder_missing")}
                      </p>
                    </div>
                  ))}
                {visibleFolders.map((folder) => {
                  const childFileCount = files.filter((f) => folderOf(f) === folder.id).length;
                  const childFolderCount = folders.filter((f) => f.parentId === folder.id).length;
                  const isDeleting = deletingFolderId === folder.id;
                  const isDropTarget = dragOverFolderId === folder.id;
                  return (
                    <div
                      key={folder.id}
                      className={cn(
                        "group relative flex flex-col gap-2 rounded-lg bg-zinc-800/40 p-4 transition-colors cursor-pointer hover:bg-zinc-700/40",
                        isDropTarget && "bg-cyan-500/10 hover:bg-cyan-500/10"
                      )}
                      onClick={() => setCurrentFolderId(folder.id)}
                      {...makeFolderDropHandlers(folder.id)}
                    >
                      <div className="flex items-start justify-between">
                        <Folder className="h-8 w-8 text-zinc-400" />
                        <Button
                          variant='ghost'
                          size='icon-sm'
                          aria-label={t("gp.delete_folder", { name: folder.name })}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteFolder(folder);
                          }}
                          disabled={isDeleting}
                          className="text-zinc-400 opacity-0 transition-opacity hover:text-red-400 focus-visible:opacity-100 group-hover:opacity-100"
                        >
                          {isDeleting ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <Trash2 />
                          )}
                        </Button>
                      </div>
                      <p className="text-sm font-bold text-white truncate">{folder.name}</p>
                      <p className="text-xs text-zinc-400">
                        {childFolderCount > 0 &&
                          `${t("gp.folders_count", { count: childFolderCount })} · `}
                        {t("gp.files_count", { count: childFileCount })}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Files */}
            {visibleFiles.map((file) => renderFileRow(file))}
          </div>
        )}
      </div>

      </div>

      <TabUploadGuide
        open={showUploadGuide}
        onOpenChange={setShowUploadGuide}
        onChooseFiles={chooseFiles}
        onDropFiles={(dropped) => {
          setShowUploadGuide(false);
          void handleFilesSelected(dropped);
        }}
        takesArrangements={takesArrangements}
        limitNote={
          isLocalLibrary
            ? t("gp.upload_guide_limit_desktop")
            : t("gp.upload_guide_limit_cloud", {
                max: MAX_USER_GP_FILES,
                size: formatSize(MAX_GP_FILE_SIZE_BYTES),
              })
        }
      />

      <LinkTabFolderDialog
        scan={folderScan}
        isLinking={isLinkingFolder}
        onClose={() => setFolderScan(null)}
        onChange={() => void pickTabFolder()}
        onLink={() => void linkScannedFolder()}
      />

      {userId && pinTarget && (
        <PinToSongDialog
          open
          onOpenChange={(open) => {
            if (!open) setPinTarget(null);
          }}
          userId={userId}
          fileId={pinTarget.id}
          fileName={pinTarget.name}
          trackIndex={0}
          tabNames={Object.fromEntries(files.map((file) => [file.id, file.name]))}
          description={t("gp.pin_body")}
          pinnedMessage={(title) => t("gp.pinned", { title })}
          onPinned={(song) => handlePinned(pinTarget, song)}
        />
      )}

      {/* ── New folder dialog ────────────────────────────────────────────── */}
      <Dialog open={showNewFolderDialog} onOpenChange={setShowNewFolderDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("gp.new_folder")}</DialogTitle>
          </DialogHeader>
          <Input
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={t("gp.folder_name")}
            maxLength={60}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateFolder();
            }}
          />
          <DialogFooter>
            <Button
              onClick={handleCreateFolder}
              loading={isCreatingFolder}
              disabled={!newFolderName.trim()}
            >
              {t("gp.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Session config modal ─────────────────────────────────────────── */}
      {showConfigModal && staged && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowConfigModal(false)}
          />

          {/* Card */}
          <div className="relative z-10 w-full max-w-md rounded-lg bg-zinc-900 p-6 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-base">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <p className="text-xs font-medium text-zinc-400">
                  {t("gp.session_setup")}
                </p>
                <h2 className="text-lg font-bold text-white leading-tight truncate max-w-[280px]">
                  {staged.gpFile.name.replace(/\.gp\w*$/i, "")}
                </h2>
                <p className="text-[11px] text-zinc-500 font-medium">
                  {staged.parsed.tracks[staged.selectedTrackIndex].name} · {staged.parsed.tempo} BPM
                </p>
              </div>
              <Button
                variant='ghost'
                size='icon'
                aria-label='Close'
                onClick={() => setShowConfigModal(false)}
                className="shrink-0"
              >
                <X />
              </Button>
            </div>

            {/* Track selector */}
            {staged.parsed.tracks.length > 1 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-zinc-400">
                  {t("gp.track")}
                </p>
                <SegmentedControl
                  label={t("gp.track")}
                  selected={[String(staged.selectedTrackIndex)]}
                  onSelect={(idx) => handleTrackSelect(Number(idx))}
                  options={staged.parsed.tracks.map((track, idx) => ({
                    value: String(idx),
                    label: track.name,
                    icon: <TrackTypeIcon type={track.trackType} />,
                  }))}
                />
              </div>
            )}

            {/* Time mode toggle */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-zinc-400">
                {t("gp.time_mode")}
              </p>
              <SegmentedControl
                label={t("gp.time_mode")}
                selected={[configFreeMode ? "free" : "limit"]}
                onSelect={(mode) => setConfigFreeMode(mode === "free")}
                options={[
                  {
                    value: "limit",
                    label: t("gp.time_limit"),
                    icon: <Clock className="h-4 w-4 shrink-0" />,
                  },
                  {
                    value: "free",
                    label: t("gp.no_limit"),
                    icon: <Infinity className="h-4 w-4 shrink-0" />,
                  },
                ]}
              />
            </div>

            {/* Time presets — only when time limit mode */}
            {!configFreeMode && (
              <div className="space-y-3 animate-in fade-in duration-base">
                <p className="text-xs font-semibold text-zinc-400">
                  {t("gp.duration")}
                </p>
                <SegmentedControl
                  label={t("gp.duration")}
                  selected={[String(configTimeMinutes)]}
                  onSelect={(min) => setConfigTimeMinutes(Number(min))}
                  options={TIME_PRESETS.map((min) => ({
                    value: String(min),
                    label: t("gp.minutes", { count: min }),
                  }))}
                />
              </div>
            )}

            {/* Start button */}
            <Button
              onClick={() =>
                startSession({ freeMode: configFreeMode, timeInMinutes: configTimeMinutes })
              }
              loading={isStarting}
              size="lg"
              className="w-full"
            >
              <span>{t("gp.start")}</span>
              <Zap className={cn("h-4 w-4 fill-current", isStarting && "hidden")} />
            </Button>
          </div>
        </div>
      )}
    </PageShell>
  );
};
