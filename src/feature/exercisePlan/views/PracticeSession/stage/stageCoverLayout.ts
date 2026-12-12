import { useEffect, useState } from "react";

import { STAGE_ORIGIN_Y, STAGE_PERSPECTIVE_VW } from "./stageCamera";
import {
  STAGE_GLASS_BOTTOM_PX,
  stageScoreSpace,
  stageTabHeight,
} from "./stageModeStore";
import { WALL_H, WALL_TOP, WALL_Z } from "./StageWallCases";

/** The frame's size on the wall (vw of the room). */
export const COVER_FRAME_SIZE = 14.5;
/** The frame's middle, as a share of the wall's height, where the window leaves it the room. */
export const COVER_FRAME_MIDDLE = 0.3;
/** The highest it can hang: any higher and its picture light runs into the ceiling. */
const HIGHEST_MIDDLE = 0.21;

/** The glass's own padding over the board (pt-5 in TablatureSection). */
const GLASS_TOP_PX = 20;
/** What is left between the frame and the score. */
const GAP_PX = 10;

/**
 * Where the cover's frame hangs on the back wall, as a share of its height —
 * or null where it can't hang at all.
 *
 * The room is cut to the window's width, the glass stands on its bottom: on a
 * short window (a laptop's) the score, right over the glass, came up over the
 * frame, white numbers on its off-white mat. So the frame goes up as far as it
 * has to, and on a window with no wall left for it, it isn't hung.
 */
export function stageCoverMiddle(
  windowWidth: number,
  windowHeight: number,
): number | null {
  if (windowWidth <= 0) return COVER_FRAME_MIDDLE;
  // Window px to a vw of the back wall, at its distance from the eye.
  const scale =
    (windowWidth / 100) *
    (STAGE_PERSPECTIVE_VW / (STAGE_PERSPECTIVE_VW - WALL_Z));
  const score = stageScoreSpace(windowHeight);
  const scoreTop =
    windowHeight -
    STAGE_GLASS_BOTTOM_PX -
    GLASS_TOP_PX -
    stageTabHeight(windowWidth, windowHeight) -
    score.height -
    score.gap;
  const lowestEdge =
    (scoreTop - GAP_PX - windowHeight * STAGE_ORIGIN_Y) / scale;
  const middle = Math.min(
    COVER_FRAME_MIDDLE,
    (lowestEdge - COVER_FRAME_SIZE / 2 - WALL_TOP) / WALL_H,
  );
  const frameTop =
    windowHeight * STAGE_ORIGIN_Y +
    (WALL_TOP + middle * WALL_H - COVER_FRAME_SIZE / 2) * scale;
  return middle < HIGHEST_MIDDLE || frameTop < 32 ? null : middle;
}

const measure = () =>
  typeof window === "undefined"
    ? COVER_FRAME_MIDDLE
    : stageCoverMiddle(window.innerWidth, window.innerHeight);

/** stageCoverMiddle for this window, following its size. */
export function useStageCoverMiddle(): number | null {
  const [middle, setMiddle] = useState(measure);
  useEffect(() => {
    const update = () => setMiddle(measure());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return middle;
}
