import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Check } from "lucide-react";
import { memo, useState } from "react";

import type { Exercise } from "../../../types/exercise.types";
import { useBpmProgressContext } from "../contexts/BpmProgressContext";
import { SpeedsMasteredDialog } from "./SpeedsMasteredDialog";

interface SpeedsMasteredButtonProps {
  exercise: Exercise;
  examMode?: boolean;
  compact?: boolean;
}

export const SpeedsMasteredButton = memo(function SpeedsMasteredButton({
  exercise,
  examMode = false,
  compact = false,
}: SpeedsMasteredButtonProps) {
  const { t } = useTranslation("session");
  const [isOpen, setIsOpen] = useState(false);
  const { bpmStages, completedBpms, isBpmLoading, onBpmToggle } = useBpmProgressContext();

  const hasBpmProgress =
    !!exercise.metronomeSpeed && bpmStages.length > 0 && !exercise.gpFileUrl && !examMode;

  if (!hasBpmProgress) return null;

  const h = compact ? "h-8" : "h-9";

  return (
    <>
      <button
        type='button'
        onClick={() => setIsOpen(true)}
        className={cn(
          PRESSABLE_KEY,
          "flex items-center gap-2 rounded-lg font-medium transition-colors",
          h,
          compact ? "px-2" : "px-2.5",
          isOpen
            ? "bg-emerald-950 text-emerald-400 hover:bg-emerald-900"
            : "bg-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-700"
        )}
        title={t("speeds_mastered.hint")}
      >
        {compact ? (
          <>
            <Check size='1em' className='h-3 w-3 shrink-0' />
            <span
              className={cn(
                "rounded bg-zinc-900 px-1 font-mono text-[11px] tabular-nums",
                completedBpms.length > 0 ? "text-emerald-400" : "text-zinc-500"
              )}>
              {completedBpms.length}/{bpmStages.length}
            </span>
          </>
        ) : (
          <>
            <span className="text-[13px] font-medium">{t("toolbar.progress")}</span>
            {/* The app's progress bar in small: a thick fill with the white glint on top. */}
            <span aria-hidden className='relative h-2 w-10 shrink-0 overflow-hidden rounded-full bg-zinc-700'>
              <span
                className='absolute inset-y-0 left-0 rounded-full bg-emerald-500'
                style={{ width: `${(completedBpms.length / bpmStages.length) * 100}%` }}
              />
              {completedBpms.length > 0 && (
                <span className='light-hide absolute left-[3px] top-[2px] h-0.5 w-[7px] rounded-full bg-white/50' />
              )}
            </span>
            <span className='text-[13px] font-semibold tabular-nums text-zinc-100'>
              {completedBpms.length}/{bpmStages.length}
            </span>
          </>
        )}
      </button>

      <SpeedsMasteredDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        exerciseId={exercise.id}
        metronomeSpeed={exercise.metronomeSpeed!}
        bpmStages={bpmStages}
        completedBpms={completedBpms}
        isLoading={isBpmLoading}
        onToggle={onBpmToggle}
      />
    </>
  );
});
