import { buttonVariants } from "assets/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { RunHistory } from "feature/exerciseGoals/components/RunHistory";
import { useTranslation } from "hooks/useTranslation";
import { X } from "lucide-react";

import { BpmProgressGrid } from "../../../components/BpmProgressGrid";
import type { Exercise } from "../../../types/exercise.types";

interface SpeedsMasteredDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  exerciseId: string;
  metronomeSpeed: NonNullable<Exercise["metronomeSpeed"]>;
  bpmStages: number[];
  completedBpms: number[];
  isLoading: boolean;
  onToggle: (bpm: number) => void;
}

/**
 * An exercise's progress: the tempos ticked off as mastered and the chart of
 * its last scored runs. Opened from the session toolbar and from the song list.
 */
export const SpeedsMasteredDialog = ({
  isOpen,
  onOpenChange,
  exerciseId,
  metronomeSpeed,
  bpmStages,
  completedBpms,
  isLoading,
  onToggle,
}: SpeedsMasteredDialogProps) => {
  const { t } = useTranslation("session");

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {/* z-index must beat the session view, overlay included, or this dialog
          opens invisibly behind it. Centred card at every width — the base
          dialog goes full-screen on phones, far too much for a row of chips. */}
      <DialogContent
        hideCloseButton
        className='left-[50%] top-[50%] z-[99999999] h-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-6 overflow-y-auto rounded-lg border-0 bg-zinc-900 p-5 text-white shadow-none sm:p-6'
        overlayClassName='z-[99999998]'>
        <div className='flex items-center gap-3'>
          <DialogTitle className='text-base font-semibold tracking-normal text-zinc-100'>
            {t("speeds_mastered.label")}
          </DialogTitle>
          <span
            className={cn(
              "rounded bg-zinc-800/60 px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
              completedBpms.length > 0 ? "text-emerald-400" : "text-zinc-400"
            )}>
            {completedBpms.length}/{bpmStages.length}
          </span>
          <DialogDescription className='sr-only'>
            {t("speeds_mastered.hint")}
          </DialogDescription>
          <DialogClose
            aria-label={t("close")}
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-mr-2 ml-auto")}>
            <X />
          </DialogClose>
        </div>
        <BpmProgressGrid
          bpmStages={bpmStages}
          completedBpms={completedBpms}
          recommendedBpm={metronomeSpeed.recommended}
          onToggle={onToggle}
          isLoading={isLoading}
          hideHeader
        />
        <RunHistory exerciseId={exerciseId} floorBpm={metronomeSpeed.min} />
      </DialogContent>
    </Dialog>
  );
};
