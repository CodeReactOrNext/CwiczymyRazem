import type { DraggableProvided } from "@hello-pangea/dnd";
import { Button } from "assets/components/ui/button";
import { formatBreak } from "feature/exercisePlan/utils/planBreaks";
import { useTranslation } from "hooks/useTranslation";
import { ArrowDown, ArrowUp, Clock, Coffee, GripVertical } from "lucide-react";

interface BreakItemProps {
  minutes: number;
  provided: DraggableProvided;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
}

/** A break among the plan's exercises: moved like one, told apart by its lighter ground. */
export const BreakItem = ({ minutes, provided, index, isFirst, isLast, onMoveUp, onMoveDown }: BreakItemProps) => {
  const { t } = useTranslation("plans");
  const { innerRef, draggableProps, dragHandleProps } = provided;

  return (
    <div ref={innerRef} {...draggableProps} className='rounded-lg bg-zinc-900/20 px-4 py-2.5'>
      <div className='flex items-center gap-4'>
        <div {...dragHandleProps} className='hidden text-muted-foreground md:block'>
          <GripVertical size='1em' />
        </div>
        <div className='flex gap-2 text-muted-foreground md:hidden'>
          <Button variant='ghost' size='icon-sm' onClick={() => onMoveUp(index)} disabled={isFirst} aria-label={t("create.move_up")}>
            <ArrowUp />
          </Button>
          <Button variant='ghost' size='icon-sm' onClick={() => onMoveDown(index)} disabled={isLast} aria-label={t("create.move_down")}>
            <ArrowDown />
          </Button>
        </div>
        <Coffee className='h-4 w-4 shrink-0 text-zinc-400' aria-hidden />
        <p className='min-w-0 flex-1 font-medium text-zinc-300'>{t("break.title")}</p>
        <span className='flex shrink-0 items-center gap-1 text-sm tabular-nums text-muted-foreground'>
          <Clock className='h-3 w-3' />
          {formatBreak(minutes, t("min"))}
        </span>
      </div>
    </div>
  );
};
