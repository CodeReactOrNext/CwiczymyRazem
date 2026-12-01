import { cn } from "assets/lib/utils";

interface CourseProgressBarProps {
  /** 0–1 */
  value: number;
  label: string;
  /** The slim bar of a course card; the default is the thick one with the highlight. */
  thin?: boolean;
  className?: string;
}

/** How much of a course is done. */
export const CourseProgressBar = ({ value, label, thin = false, className }: CourseProgressBarProps) => {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);

  return (
    <div
      role='progressbar'
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("overflow-hidden rounded-full bg-zinc-800", thin ? "h-1.5" : "h-3", className)}>
      <div
        className={cn(
          "h-full rounded-full bg-emerald-500 transition-[width] duration-slow",
          // The highlight needs a fill tall enough to carry it, and wide enough
          // not to be all cap.
          !thin && percent > 0 && "bar-shine min-w-3 [--shine-inset:5px]",
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
};
