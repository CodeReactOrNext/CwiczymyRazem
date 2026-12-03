import { cn } from "assets/lib/utils";
import type { ReactNode } from "react";

/**
 * A step's main button, pinned to the bottom of the dialog. A step grows as it
 * listens (the "you can continue" mark, a warning, the device pickers), and on
 * a short laptop screen or a phone the button used to drop below the fold,
 * where players never found it. When everything fits it sits where it always
 * did; the negative margins carry its background across the step's padding.
 */
export const StepFooter = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cn(
      "sticky bottom-0 z-10 -mx-5 mt-auto flex justify-end bg-zinc-950 px-5 py-3 sm:-mx-12 sm:px-12 shortwide:-mx-8 shortwide:px-8 shortwide:py-2",
      className,
    )}>
    {children}
  </div>
);
