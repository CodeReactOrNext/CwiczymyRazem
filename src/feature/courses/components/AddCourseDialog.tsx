import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "assets/components/ui/dialog";
import { Input } from "assets/components/ui/input";
import { cn } from "assets/lib/utils";
import axios from "axios";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import { FolderOpen, Loader2, Monitor } from "lucide-react";
import type { DragEvent } from "react";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { SkillsType } from "types/skillsTypes";

import { useCourseCache } from "../hooks/useCourses";
import { fetchYoutubePlaylist } from "../services/coursesApi";
import { getCoursesApi, isFolderCoursesAvailable } from "../services/coursesBridge";
import { saveYoutubeCourse } from "../services/youtubeCourses";
import type { Course, CourseScan, CourseSource } from "../types/course.types";
import type { PlaylistData } from "../utils/youtubePlaylist";
import { buildYoutubeCourse, groupIntoModules, parsePlaylistId } from "../utils/youtubePlaylist";
import { CategoryPicker } from "./CategoryPicker";
import { ScanPreview } from "./ScanPreview";

const noopSubscribe = () => () => {};

interface AddCourseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * "Add a course": a folder on this computer (desktop app) or a YouTube
 * playlist. A folder is scanned and shown before anything is saved; nothing in
 * it is copied or uploaded.
 */
export const AddCourseDialog = ({ open, onOpenChange }: AddCourseDialogProps) => {
  const { t } = useTranslation("courses");
  const isDesktop = useSyncExternalStore(noopSubscribe, isFolderCoursesAvailable, () => false);
  const { store, invalidateList } = useCourseCache();

  const [pickedSource, setPickedSource] = useState<CourseSource | null>(null);
  const source: CourseSource = pickedSource ?? (isDesktop ? "folder" : "youtube");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [scan, setScan] = useState<CourseScan | null>(null);
  const [link, setLink] = useState("");
  const [playlist, setPlaylist] = useState<PlaylistData | null>(null);
  const [categories, setCategories] = useState<SkillsType[]>(["technique"]);
  const moduleCount = playlist ? groupIntoModules(playlist.videos).length : 0;

  const reset = () => {
    setPickedSource(null);
    setError(null);
    setIsBusy(false);
    setScan(null);
    setLink("");
    setPlaylist(null);
    setCategories(["technique"]);
  };

  const close = () => {
    onOpenChange(false);
    reset();
  };

  const finish = (courses: Course[]) => {
    courses.forEach(store);
    void invalidateList();
    toast.success(t("add.added"));
    close();
  };

  const runScan = async (work: () => Promise<CourseScan | null>) => {
    setError(null);
    setIsBusy(true);
    try {
      const result = await work();
      // Null: the player closed the folder picker.
      if (!result) return;
      if (result.courses.length === 0) setError(t("add.no_lessons"));
      else setScan(result);
    } catch {
      setError(t("add.scan_failed"));
    } finally {
      setIsBusy(false);
    }
  };

  const chooseFolder = () => {
    const api = getCoursesApi();
    if (api) void runScan(() => api.pickFolder());
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingOver(false);
    const api = getCoursesApi();
    const [dropped] = Array.from(event.dataTransfer.files);
    const folderPath = api && dropped ? api.pathForFile(dropped) : null;
    if (api && folderPath) void runScan(() => api.scanPath(folderPath));
  };

  const findPlaylist = async (value: string = link) => {
    setError(null);
    setPlaylist(null);
    if (!parsePlaylistId(value)) {
      setError(t("add.playlist_invalid"));
      return;
    }
    setIsBusy(true);
    try {
      setPlaylist(await fetchYoutubePlaylist(value));
    } catch (failure) {
      const status = axios.isAxiosError(failure) ? failure.response?.status : undefined;
      setError(
        t(
          status === 400
            ? "add.playlist_invalid"
            : status === 404
              ? "add.playlist_not_found"
              : "add.playlist_failed",
        ),
      );
    } finally {
      setIsBusy(false);
    }
  };

  const addPlaylist = () => {
    if (!playlist) return;
    finish([saveYoutubeCourse({ ...buildYoutubeCourse(playlist, Date.now()), category: categories[0], categories })]);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className={cn("gap-6", scan ? "sm:max-w-3xl" : "sm:max-w-xl")}>
        <DialogHeader>
          <DialogTitle>{t("add.title")}</DialogTitle>
        </DialogHeader>

        {scan ? (
          <ScanPreview scan={scan} onBack={() => setScan(null)} onAdded={finish} />
        ) : (
          <>
            <SegmentedControl<CourseSource>
              label={t("add.source")}
              options={[
                { value: "folder", label: t("add.source_folder") },
                { value: "youtube", label: t("add.source_youtube") },
              ]}
              selected={[source]}
              onSelect={(value) => {
                setPickedSource(value);
                setError(null);
              }}
            />

            {source === "folder" &&
              (isDesktop ? (
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex flex-col items-center gap-4 rounded-lg px-6 py-12 text-center transition-background",
                    isDraggingOver ? "bg-emerald-500/10" : "bg-zinc-950/60",
                  )}>
                  {isBusy ? (
                    <>
                      <Loader2 className='h-7 w-7 animate-spin text-zinc-400' aria-hidden='true' />
                      <p className='text-sm font-medium text-zinc-200'>{t("add.scanning")}</p>
                    </>
                  ) : (
                    <>
                      <FolderOpen className='h-7 w-7 text-zinc-400' aria-hidden='true' />
                      <div className='space-y-1'>
                        <p className='text-base font-semibold text-zinc-100'>{t("add.drop_title")}</p>
                        <p className='text-sm text-zinc-400'>{t("add.drop_hint")}</p>
                      </div>
                      <Button onClick={chooseFolder}>{t("add.choose_folder")}</Button>
                    </>
                  )}
                </div>
              ) : (
                <p className='rounded-lg bg-zinc-950/60 px-6 py-10 text-center text-sm text-zinc-400'>
                  {t("add.folder_desktop_only")}
                </p>
              ))}

            {source === "youtube" && (
              <div className='space-y-5'>
                <form
                  className='space-y-2'
                  onSubmit={(event) => {
                    event.preventDefault();
                    void findPlaylist();
                  }}>
                  <label htmlFor='course-playlist-link' className='text-sm font-medium text-zinc-200'>
                    {t("add.playlist_label")}
                  </label>
                  {/* A pasted link is looked up at once; a typed one on Enter. No "Find" key in between. */}
                  <div className='relative'>
                    <Input
                      id='course-playlist-link'
                      value={link}
                      onChange={(event) => setLink(event.target.value)}
                      onPaste={(event) => {
                        const pasted = event.clipboardData.getData("text").trim();
                        if (!pasted) return;
                        event.preventDefault();
                        setLink(pasted);
                        void findPlaylist(pasted);
                      }}
                      placeholder={t("add.playlist_placeholder")}
                      autoComplete='off'
                      className='pr-10'
                    />
                    {isBusy && (
                      <Loader2
                        className='absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-zinc-400'
                        aria-label={t("add.finding")}
                      />
                    )}
                  </div>
                </form>

                {playlist && (
                  <>
                    <div className='flex items-center gap-4 rounded-lg bg-zinc-950/60 p-3'>
                      {playlist.thumbnail && (
                        // eslint-disable-next-line @next/next/no-img-element -- a YouTube thumbnail, outside next/image's hosts
                        <img
                          src={playlist.thumbnail}
                          alt=''
                          className='aspect-video w-28 shrink-0 rounded object-cover'
                        />
                      )}
                      <div className='min-w-0 space-y-0.5'>
                        <p className='line-clamp-2 text-base font-semibold text-zinc-100'>{playlist.title}</p>
                        <p className='text-[13px] tabular-nums text-zinc-400'>
                          {t("count.videos", { count: playlist.videos.length })}
                          {moduleCount > 1 && ` · ${t("count.modules", { count: moduleCount })}`}
                        </p>
                      </div>
                    </div>
                    <CategoryPicker value={categories} onChange={setCategories} />
                    <div className='flex flex-wrap items-center justify-between gap-4'>
                      {/* Said here, before it surprises anyone on another computer. */}
                      <p className='flex items-center gap-2 text-[13px] text-zinc-400'>
                        <Monitor className='h-4 w-4 shrink-0' aria-hidden='true' />
                        {t("add.saved_in_browser")}
                      </p>
                      <Button size='lg' onClick={addPlaylist}>
                        {t("add.add_to_shelf")}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}

            {error && (
              <p role='alert' className='text-sm text-rose-400'>
                {error}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
