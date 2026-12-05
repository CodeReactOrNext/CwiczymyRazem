import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { StateDot } from "feature/exercisePlan/views/PracticeSession/components/StateDot";
import type { ReactNode } from "react";

interface ChoiceKeyProps {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  /** The green dot of a picked option; off for dense grids (keys, chord types). */
  dot?: boolean;
  disabled?: boolean;
  className?: string;
}

/** One of several options as a key: the picked one turns green (emerald/15 + dot). */
export const ChoiceKey = ({ selected, onClick, children, dot = true, disabled, className }: ChoiceKeyProps) => (
  <button
    type='button'
    aria-pressed={selected}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      PRESSABLE_KEY,
      "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3.5 text-sm transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
      selected ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700",
      className,
    )}>
    {dot && selected && <StateDot on />}
    {children}
  </button>
);
