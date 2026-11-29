import { useEffect } from "react";

import { shiftedBy } from "../utils/tempoMap";
import type { BackingTrackController } from "./useBackingTrackSession";

/** One press of [ or ]; Shift moves five times as far. */
export const NUDGE_MS = 20;
export const NUDGE_COARSE_FACTOR = 5;

/**
 * [ and ] shift the whole recording against the tab, live, for the moment a
 * synced recording still drifts on this machine (an output device that adds
 * latency). Bar 1 and every pinned bar move together, so the tempo between
 * them stays as the sync tool left it. Chosen because the session already
 * spends Space, J/K, the arrows and Enter (see ShortcutsLegend).
 */
export function useBackingNudgeKeys(controller: BackingTrackController) {
  const { enabled, alignment, setAlignment } = controller;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      if (event.key !== "[" && event.key !== "]") return;
      event.preventDefault();
      const steps =
        (event.key === "[" ? -1 : 1) *
        (event.shiftKey ? NUDGE_COARSE_FACTOR : 1);
      setAlignment(shiftedBy(alignment, steps * NUDGE_MS));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, alignment, setAlignment]);
}
