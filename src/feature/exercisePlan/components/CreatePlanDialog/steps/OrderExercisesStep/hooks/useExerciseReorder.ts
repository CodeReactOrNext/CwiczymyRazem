import type { DropResult } from "@hello-pangea/dnd";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { movePlanRow, toPlanRows } from "feature/exercisePlan/utils/planBreaks";
import { useCallback } from "react";

/** Moves the plan's rows — its exercises and the breaks between them. */
interface UseExerciseReorderProps {
  exercises: Exercise[];
  onExercisesReorder: (exercises: Exercise[]) => void;
}

interface UseExerciseReorderReturn {
  handleDragEnd: (result: DropResult) => void;
  handleMoveUp: (index: number) => void;
  handleMoveDown: (index: number) => void;
}

export const useExerciseReorder = ({
  exercises,
  onExercisesReorder,
}: UseExerciseReorderProps): UseExerciseReorderReturn => {
  const handleDragEnd = useCallback(
    (result: DropResult) => {
      if (!result.destination) return;

      onExercisesReorder(movePlanRow(exercises, result.source.index, result.destination.index));
    },
    [exercises, onExercisesReorder]
  );

  const handleMoveUp = useCallback(
    (index: number) => {
      if (index === 0) return;
      onExercisesReorder(movePlanRow(exercises, index, index - 1));
    },
    [exercises, onExercisesReorder]
  );

  const handleMoveDown = useCallback(
    (index: number) => {
      if (index === toPlanRows(exercises).length - 1) return;
      onExercisesReorder(movePlanRow(exercises, index, index + 1));
    },
    [exercises, onExercisesReorder]
  );

  return {
    handleDragEnd,
    handleMoveUp,
    handleMoveDown,
  };
}; 