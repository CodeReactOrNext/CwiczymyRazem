import { useQueryClient } from "@tanstack/react-query";
import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Circle, Loader2, Square } from "lucide-react";
import { useEffect, useState } from "react";

import { formatClock, useElapsedSeconds, useSecondsLeft } from "../hooks/useTakeClock";
import { isTakeRecordingAvailable, startTake, stopTake, TAKE_COUNTDOWN_MS } from "../services/takeController";
import { useTakeStore } from "../store/takeStore";
import { TakeCountdown } from "./TakeCountdown";
import { TakeLivePreview } from "./TakeLivePreview";
import type { RecorderTab } from "./TakeRecorderDialog";
import { TakeRecorderDialog } from "./TakeRecorderDialog";
import { TAKES_QUERY_KEY } from "./TakesPane";

interface TakeRecorderButtonProps {
  /** What is being played — goes into the file name. */
  title?: string;
  /** Icon-only trigger to match the compact toolbar layout. */
  compact?: boolean;
  /** Height class to align with sibling toolbar buttons. */
  h?: string;
}

/**
 * Desktop-only: records the player's playing to a file on their computer —
 * the guitar with the backing as audio, the tablature with the score as a
 * video, or the player on camera with the fretboard or the tab. Renders
 * nothing on the web build (window.takes is absent).
 *
 * A click opens the Record window, where a take is set up and started. Start
 * counts down 3, 2, 1 first; a click during the countdown calls it off, and a
 * click while a take runs ends it and shows what was recorded.
 */
export const TakeRecorderButton = ({ title = "", compact = false, h = "h-12" }: TakeRecorderButtonProps) => {
  const { t } = useTranslation("session");
  const queryClient = useQueryClient();
  const status = useTakeStore((state) => state.status);
  const startedAt = useTakeStore((state) => state.startedAt);
  const countdownEndsAt = useTakeStore((state) => state.countdownEndsAt);

  // The bridge only exists in the desktop window, never during server render.
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setAvailable(isTakeRecordingAvailable()), 0);
    return () => window.clearTimeout(id);
  }, []);

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<RecorderTab>("new");
  const elapsed = useElapsedSeconds(status === "recording" ? startedAt : null);
  const secondsLeft = useSecondsLeft(status === "countdown" ? countdownEndsAt : null, TAKE_COUNTDOWN_MS / 1000);

  // A take belongs to the session it was started in: leaving ends and keeps it.
  useEffect(() => () => void stopTake(), []);

  // A take that did not start says why in the window it was started from.
  useEffect(
    () =>
      useTakeStore.subscribe((state, previous) => {
        const wasStarting = previous.status === "countdown" || previous.status === "starting";
        if (state.status === "idle" && wasStarting && state.failure) {
          setTab("new");
          setOpen(true);
        }
      }),
    [],
  );

  if (!available) return null;

  const busy = status === "starting" || status === "saving";
  const recording = status === "recording";
  const counting = status === "countdown";

  const stopAndShow = async () => {
    await stopTake();
    await queryClient.invalidateQueries({ queryKey: TAKES_QUERY_KEY });
    // What was just recorded is the first thing in the list.
    setTab("takes");
    setOpen(true);
  };

  const handleTrigger = () => {
    if (busy) return;
    if (counting) {
      void stopTake();
      return;
    }
    if (recording) {
      void stopAndShow();
      return;
    }
    setTab("new");
    setOpen(true);
  };

  const handleStart = () => {
    // The window would be in the picture, and covers the board.
    setOpen(false);
    void startTake(title);
  };

  const triggerLabel = recording
    ? t("takes.stop")
    : counting
      ? t("takes.countdown_cancel")
      : status === "starting"
        ? t("takes.starting")
        : status === "saving"
          ? t("takes.saving")
          : t("takes.title");

  const iconSize = compact ? "h-3.5 w-3.5" : "h-4 w-4 shrink-0";

  return (
    <>
      <button
        type='button'
        onClick={handleTrigger}
        disabled={busy}
        title={triggerLabel}
        aria-label={triggerLabel}
        className={cn(
          PRESSABLE_KEY,
          "flex items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-400/60 disabled:opacity-70",
          compact ? "h-8 justify-center px-2" : cn("gap-2 px-4", h),
          recording || counting
            ? "bg-red-950 text-red-400 hover:bg-red-900"
            : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white",
        )}>
        {busy ? (
          <Loader2 className={cn("animate-spin", iconSize)} />
        ) : recording ? (
          <Square className={cn("fill-current", compact ? "h-3 w-3" : "h-3.5 w-3.5 shrink-0")} />
        ) : counting ? (
          <span className={cn("font-teko text-lg font-semibold leading-none tabular-nums", compact && "px-0.5")}>
            {secondsLeft}
          </span>
        ) : (
          <Circle className={iconSize} />
        )}
        {recording ? (
          <span className={cn("font-semibold tabular-nums", compact ? "ml-1.5 text-[11px]" : "text-[11px]")}>
            {formatClock(elapsed)}
          </span>
        ) : (
          !compact && !counting && <span className='text-[11px] font-semibold'>{t("takes.short")}</span>
        )}
      </button>

      <TakeRecorderDialog open={open} onOpenChange={setOpen} tab={tab} onTabChange={setTab} onStart={handleStart} />
      <TakeCountdown />
      <TakeLivePreview onStop={() => void stopAndShow()} />
    </>
  );
};
