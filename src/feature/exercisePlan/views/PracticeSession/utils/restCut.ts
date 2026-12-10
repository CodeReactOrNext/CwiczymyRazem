import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";

import type { TempoRuler } from "../hooks/tempoBeatClock";
import { type TabPlayUntil, tabPlayUntil } from "./tabPlayUntil";

/** How many bar lines back one that lands on a whole beat is looked for. */
const MAX_STEPS_BACK = 8;
const EPS = 1e-6;

/**
 * The bar line a round of playing stops on: the last one the round's time still
 * fits. Playback resumes on whole beats only (useMetronome), so in an odd meter
 * — a 7/8 bar is three and a half of them — the line has to be one of those, or
 * the tab would come back half a beat off.
 */
export function restCut(
  measures: TablatureMeasure[] | null | undefined,
  ruler: TempoRuler,
  bpm: number,
  endSec: number,
): TabPlayUntil | null {
  let limit = endSec;
  for (let i = 0; i < MAX_STEPS_BACK; i++) {
    const cut = tabPlayUntil(measures, ruler, bpm, limit, 0, Infinity);
    if (!cut || cut.beat <= 0) return null;
    if (Math.abs(cut.beat - Math.round(cut.beat)) < EPS) return cut;
    limit = (cut.warped * 60) / bpm - 0.01;
  }
  return null;
}
