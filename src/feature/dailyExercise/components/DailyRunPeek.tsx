import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "assets/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import type { DailyExerciseEntry } from "feature/dailyExercise/types/dailyExercise.types";
import { useIsCompactViewport } from "hooks/useMediaQuery";
import { useTranslation } from "hooks/useTranslation";
import dynamic from "next/dynamic";
import type { MouseEvent, ReactElement } from "react";
import { useRef, useState } from "react";

// Brings the charts with it, so Home only loads it once a run is opened.
const DailyRunCard = dynamic(() => import("./DailyRunCard"), {
  ssr: false,
  loading: () => <div className='h-[340px]' />,
});

/** Long enough that crossing the board on the way elsewhere opens nothing. */
const HOVER_DELAY_MS = 300;

interface DailyRunPeekProps {
  dayKey: string;
  entry: DailyExerciseEntry;
  /** The board row; takes a ref and event handlers. */
  children: ReactElement;
}

/**
 * Opens how a player's run on the daily board was played: over the board for a
 * mouse that rests on the row, in a sheet for a tap or the keyboard.
 */
export const DailyRunPeek = ({ dayKey, entry, children }: DailyRunPeekProps) => {
  const { t } = useTranslation("dashboard");
  const isCompact = useIsCompactViewport();
  const [hoverOpen, setHoverOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // What last pointed at the row. A tap focuses it too, which Radix would
  // otherwise take for a keyboard asking for the tooltip.
  const pointer = useRef<string | null>(null);

  const openOnClick = (event: MouseEvent) => {
    // The name and the avatar still lead to the profile.
    if ((event.target as Element).closest("a")) return;
    // Keeps Radix from closing what the mouse is already looking at.
    event.preventDefault();
    if (pointer.current === "mouse" && event.detail > 0) setHoverOpen(true);
    else {
      setHoverOpen(false);
      setSheetOpen(true);
    }
  };

  const title = t("daily_exercise.run_of", { name: entry.displayName });

  return (
    <>
      <Tooltip
        delayDuration={HOVER_DELAY_MS}
        open={hoverOpen}
        onOpenChange={(open) =>
          setHoverOpen(open && pointer.current === "mouse")
        }>
        <TooltipTrigger
          asChild
          onPointerEnter={(e) => {
            pointer.current = e.pointerType;
          }}
          onPointerDown={(e) => {
            pointer.current = e.pointerType;
          }}
          onClick={openOnClick}>
          {children}
        </TooltipTrigger>
        {/* The label is what screen readers get, instead of the charts read out. */}
        <TooltipContent
          aria-label={title}
          side={isCompact ? "bottom" : "left"}
          sideOffset={12}
          collisionPadding={16}
          className='max-h-[var(--radix-tooltip-content-available-height)] w-[27rem] max-w-[calc(100vw-2rem)] translate-y-0 overflow-y-auto bg-zinc-900 p-5 text-left text-sm font-normal text-zinc-100 shadow-xl ring-1 ring-white/10'>
          <p translate='no' className='mb-4 truncate text-base font-bold'>
            {entry.displayName}
          </p>
          <DailyRunCard dayKey={dayKey} entry={entry} />
        </TooltipContent>
      </Tooltip>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side='bottom'
          aria-describedby={undefined}
          className='max-h-[85dvh] overflow-y-auto rounded-t-lg border-t-0 bg-zinc-900 pb-[max(1.5rem,env(safe-area-inset-bottom))]'>
          <SheetHeader className='mb-5 pr-12 text-left'>
            <SheetTitle translate='no' className='truncate'>
              {entry.displayName}
            </SheetTitle>
          </SheetHeader>
          <DailyRunCard dayKey={dayKey} entry={entry} />
        </SheetContent>
      </Sheet>
    </>
  );
};
