import { useBpmProgress } from "../hooks/useBpmProgress";
import type { Exercise } from "../types/exercise.types";
import { SpeedsMasteredDialog } from "../views/PracticeSession/components/SpeedsMasteredDialog";

interface ExerciseProgressDialogProps {
  exercise: Exercise;
  onClose: () => void;
}

/**
 * An exercise's progress outside a session — the tempos mastered and the chart
 * of its last runs, the same dialog the session toolbar opens. Render it only
 * while it is open: mounting is what reads the exercise's tempos, so a list
 * never reads them for every row. Nothing shows for an exercise without a tempo.
 */
export const ExerciseProgressDialog = ({ exercise, onClose }: ExerciseProgressDialogProps) => {
  const { bpmStages, completedBpms, isLoading, handleToggleBpm } = useBpmProgress(exercise);

  if (!exercise.metronomeSpeed) return null;

  return (
    <SpeedsMasteredDialog
      isOpen
      onOpenChange={(isOpen) => !isOpen && onClose()}
      exerciseId={exercise.id}
      metronomeSpeed={exercise.metronomeSpeed}
      bpmStages={bpmStages}
      completedBpms={completedBpms}
      isLoading={isLoading}
      onToggle={handleToggleBpm}
    />
  );
};
