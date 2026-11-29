import { PRESSABLE } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { ExerciseProgressDialog } from "feature/exercisePlan/components/ExerciseProgressDialog";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { SONG_TAB_METRONOME_SPEED,songExerciseId } from "feature/exercisePlan/utils/songToExercise";
import type { Song } from "feature/songs/types/songs.type";
import { useTranslation } from "hooks/useTranslation";
import { TrendingUp } from "lucide-react";
import { useState } from "react";

/**
 * The song's tab as the exercise its session plays it as (songs/practice/[songId]):
 * the same id, so the tempos and runs are the ones saved there.
 */
const songTabExercise = (song: Song): Exercise => ({
  id: songExerciseId(song.id),
  title: song.title,
  description: song.artist,
  difficulty: "medium",
  category: "mixed",
  timeInMinutes: 10,
  instructions: [],
  tips: [],
  metronomeSpeed: SONG_TAB_METRONOME_SPEED,
  relatedSkills: [],
});

/**
 * Key on a song row that opens the progress of its tab — the tempos mastered
 * and the chart of the last runs, the same dialog the session has.
 */
export const SongProgressButton = ({ song }: { song: Song }) => {
  const { t } = useTranslation("songs");
  const [isOpen, setIsOpen] = useState(false);

  return (
    // The row itself is clickable, and a dialog's clicks bubble to it through
    // React even from its portal — they stop here.
    <div className='contents' onClick={(e) => e.stopPropagation()}>
      <button
        type='button'
        aria-label={t("board.show_progress", { title: song.title })}
        title={t("board.show_progress", { title: song.title })}
        onClick={() => setIsOpen(true)}
        className={cn(
          PRESSABLE,
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-b-black/30 bg-white/10 text-zinc-200 transition-background hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        )}>
        <TrendingUp className='h-4 w-4' />
      </button>
      {/* Mounted only while open, so the list doesn't read every song's tempos. */}
      {isOpen && <ExerciseProgressDialog exercise={songTabExercise(song)} onClose={() => setIsOpen(false)} />}
    </div>
  );
};
