import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "assets/components/ui/select";
import { cn } from "assets/lib/utils";
import { resolveTabEditorTuning, tabEditorTunings } from "feature/exercisePlan/utils/tabEditorTuning";
import type { Instrument } from "utils/audio/tunings";

interface TabTuningSelectProps {
  instrument: Instrument;
  value: string;
  onChange: (tuningId: string) => void;
  label: string;
  className?: string;
  /** Above the surface it opens from — the Tab Editor's fixed toolbar sits at z-60. */
  contentClassName?: string;
}

/** Which tuning a tab is written in — the presets the Tab Editor's grid can draw. */
export const TabTuningSelect = ({
  instrument,
  value,
  onChange,
  label,
  className,
  contentClassName,
}: TabTuningSelectProps) => {
  const current = resolveTabEditorTuning(instrument, value);

  return (
    <Select value={current.id} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn("h-8 gap-2 text-xs", className)}>
        {/* The trigger line-clamps its span children (display: -webkit-box), which
            drops flex and its gap — so the space between the two is a margin. */}
        <span className='min-w-0 text-left'>
          <span className='mr-2 font-medium text-zinc-100'>{current.name}</span>
          <span className='text-zinc-500'>{current.notation}</span>
        </span>
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {tabEditorTunings(instrument).map((tuning) => (
          <SelectItem key={tuning.id} value={tuning.id}>
            <span className='flex items-baseline gap-2'>
              <span>{tuning.name}</span>
              <span className='text-xs text-zinc-500'>{tuning.notation}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
