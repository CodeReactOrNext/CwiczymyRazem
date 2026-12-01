import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import {
  TablatureResizeHandle,
  useTablatureHeight,
} from "feature/exercisePlan/views/PracticeSession/components/useTablatureHeight";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { useTranslation } from "hooks/useTranslation";
import { Minus, Pause, Play, Plus, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { readCourseFile } from "../../services/coursesBridge";
import type { CourseAttachment } from "../../types/course.types";

// AlphaTab is ~300 KB gzipped: loaded only when a lesson's tab is opened.
const AlphaTabScoreViewer = dynamic(
  () =>
    import(
      "feature/exercisePlan/views/PracticeSession/components/AlphaTabScoreViewer/AlphaTabScoreViewer"
    ).then((mod) => mod.AlphaTabScoreViewer),
  { ssr: false },
);

const BPM_STEP = 5;
const MIN_BPM = 30;
const MAX_BPM = 300;

interface CourseTabStripProps {
  courseId: string;
  tab: CourseAttachment;
  onClose: () => void;
  /** So the lesson can stop its video when the tab starts playing. */
  onPlayingChange: (isPlaying: boolean) => void;
}

/**
 * A Guitar Pro file from the lesson's folder, beside the video: the same viewer
 * and synth a practice session uses, without the session around it. No
 * microphone, no scoring: this is for reading along with the teacher.
 */
export const CourseTabStrip = ({ courseId, tab, onClose, onPlayingChange }: CourseTabStripProps) => {
  const { t } = useTranslation("courses");
  const [isPlaying, setIsPlaying] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  // Null until the player changes it: the file's own tempo is the default.
  const [pickedBpm, setPickedBpm] = useState<number | null>(null);

  const { data, isError } = useQuery({
    queryKey: ["course-tab", courseId, tab.id],
    queryFn: async () => {
      const file = await readCourseFile(courseId, tab.id);
      if (!file) throw new Error("Tab file is gone");
      const parsed = await parseTabFile(file);
      return { file, tempo: Math.round(parsed.tempo) };
    },
    staleTime: Infinity,
    retry: false,
  });

  // Its own remembered height: a tab beside a video wants a different one than a session's.
  const { height, setHeight, clearHeight } = useTablatureHeight({ storageKey: "course-tab-height" });

  const bpm = pickedBpm ?? data?.tempo ?? 120;

  const setPlaying = (playing: boolean) => {
    if (playing) setStartTime(Date.now());
    setIsPlaying(playing);
    onPlayingChange(playing);
  };

  const changeBpm = (direction: 1 | -1) =>
    setPickedBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, bpm + direction * BPM_STEP)));

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <Button
          size='icon-sm'
          onClick={() => setPlaying(!isPlaying)}
          disabled={!data}
          aria-label={t(isPlaying ? "files.stop_tab" : "files.play_tab")}>
          {isPlaying ? <Pause fill='currentColor' /> : <Play fill='currentColor' />}
        </Button>
        <p className='min-w-0 flex-1 truncate text-sm font-medium text-zinc-100'>{tab.title}</p>
        <div className='flex items-center gap-1' role='group' aria-label={t("files.tempo")}>
          <Button
            variant='ghost'
            size='icon-sm'
            onClick={() => changeBpm(-1)}
            disabled={!data || bpm <= MIN_BPM}
            aria-label={t("files.slower")}>
            <Minus />
          </Button>
          <span translate='no' className='w-16 text-center text-sm font-medium tabular-nums text-zinc-100'>
            {bpm} BPM
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            onClick={() => changeBpm(1)}
            disabled={!data || bpm >= MAX_BPM}
            aria-label={t("files.faster")}>
            <Plus />
          </Button>
        </div>
        <Button variant='ghost' size='icon-sm' onClick={onClose} aria-label={t("files.close_tab")}>
          <X />
        </Button>
      </div>

      {isError ? (
        <p role='alert' className='px-1 py-6 text-sm text-zinc-400'>
          {t("files.open_failed")}
        </p>
      ) : data ? (
        <AlphaTabScoreViewer
          rawGpFile={data.file}
          mode='tab'
          isPlaying={isPlaying}
          countInRemaining={0}
          startTime={startTime}
          bpm={bpm}
          isMetronomeMuted
          heightPx={height}
          // The same drag handle as in a practice session: pull the bottom
          // edge down for more of the tab, double-click to put it back.
          resizeHandle={<TablatureResizeHandle height={height} onChange={setHeight} onReset={clearHeight} />}
          notationDarkModeOverride
          className='bg-zinc-950/70'
        />
      ) : (
        <Skeleton className='rounded-lg' style={{ height }} />
      )}
    </div>
  );
};
