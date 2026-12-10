import type { DropResult } from "@hello-pangea/dnd";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { toPlanRows } from "feature/exercisePlan/utils/planBreaks";

import { BreakItem } from "./BreakItem";
import { ExerciseItem } from "./ExerciseItem";

interface ExerciseListProps {
  exercises: Exercise[];
  onDragEnd: (result: DropResult) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
}

export const ExerciseList = ({
  exercises,
  onDragEnd,
  onMoveUp,
  onMoveDown,
}: ExerciseListProps) => {
  const rows = toPlanRows(exercises);

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable droppableId='exercises'>
        {(provided) => (
          <div
            {...provided.droppableProps}
            ref={provided.innerRef}
            className='space-y-2'>
            {rows.map((row, index) => (
              <Draggable key={row.id} draggableId={row.id} index={index}>
                {(provided) => {
                  const placement = {
                    provided,
                    index,
                    isFirst: index === 0,
                    isLast: index === rows.length - 1,
                    onMoveUp,
                    onMoveDown,
                  };
                  return row.kind === "break" ? (
                    <BreakItem minutes={row.minutes} {...placement} />
                  ) : (
                    <ExerciseItem exercise={row.exercise} {...placement} />
                  );
                }}
              </Draggable>
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
};
