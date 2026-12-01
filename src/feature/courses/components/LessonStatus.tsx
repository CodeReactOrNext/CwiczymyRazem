import { cn } from "assets/lib/utils";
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
        <span className='h-3 w-3 rounded-full bg-zinc-900' />
      </span>
    );
  }
  return <span className={cn(size, "bg-zinc-800")} />;
};
