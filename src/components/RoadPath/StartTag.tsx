import { cn } from "assets/lib/utils";
import { m } from "framer-motion";

interface StartTagProps {
  label: string;
  className?: string;
}

/**
 * The white tag that bobs over the stop to play next — on the Journey road, in
 * Jam Room, on roadmaps and on the scale tree. Sits above the top edge of the
 * `relative` box it is placed in.
 */
export const StartTag = ({ label, className }: StartTagProps) => (
  <m.span
    aria-hidden
    className={cn(
      "absolute -top-10 z-20 whitespace-nowrap rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950",
      className,
    )}
    animate={{ y: [0, -5, 0] }}
    transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
    {label}
    <span className='absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-zinc-100' />
  </m.span>
);
