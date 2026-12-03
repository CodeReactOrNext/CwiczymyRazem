import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Check } from "lucide-react";

interface LessonStatusProps {
  done: boolean;
  /** 0–1: how far into an unfinished lesson the player is. */
  fraction: number;
  className?: string;
}

/** A lesson's state as one mark: finished, partly watched, or not started. */
export const LessonStatus = ({ done, fraction, className }: LessonStatusProps) => {
  const size = cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full", className);
  // Inside a toggle, an open lesson shows the tick it would get on hover.
  const hoverTick = (
    <Check
      className='h-3 w-3 text-zinc-300 opacity-0 transition-opacity group-hover/status:opacity-100'
      strokeWidth={3.5}
      aria-hidden='true'
    />
  );

  if (done) {
    return (
      <span className={cn(size, "bg-emerald-500 text-zinc-950")}>
        <Check className='h-3 w-3' strokeWidth={3.5} aria-hidden='true' />
      </span>
    );
  }
  if (fraction > 0) {
    const percent = Math.round(fraction * 100);
    return (
      <span
        className={size}
        style={{ background: `conic-gradient(rgb(16 185 129) ${percent}%, rgb(63 63 70) 0)` }}>
        <span className='flex h-3 w-3 items-center justify-center rounded-full bg-zinc-900'>{hoverTick}</span>
      </span>
    );
  }
  return <span className={cn(size, "bg-zinc-800 group-hover/status:bg-zinc-700")}>{hoverTick}</span>;
};

interface LessonStatusToggleProps extends LessonStatusProps {
  number: number;
  onToggle: (done: boolean) => void;
}

/**
 * The same mark as a key: ticks a lesson off by hand, for one watched
 * somewhere else, or takes the tick back.
 */
export const LessonStatusToggle = ({ number, onToggle, done, fraction }: LessonStatusToggleProps) => {
  const { t } = useTranslation("courses");
  const label = t(done ? "list.mark_not_done" : "list.mark_done", { number });
  return (
    <button
      type='button'
      onClick={() => onToggle(!done)}
      aria-pressed={done}
      aria-label={label}
      title={label}
      className='group/status flex h-11 w-9 shrink-0 items-center justify-center rounded-lg transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
      <LessonStatus done={done} fraction={fraction} />
    </button>
  );
};
