import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import type { CSSProperties } from "react";
import { useMemo, useSyncExternalStore } from "react";

import { stageVideoTabHeight } from "./stageModeStore";

/*
 * The stage of a session that plays to a YouTube video: the video stands whole
 * over the tab, and everything else goes beside it. YouTube allows nothing in
 * front of any part of its player, so this is the one place that says where the
 * player, the tab under it and the free columns at its sides are.
 */

/** The player's top edge; the desktop app's titlebar takes the first 40 px. */
const TOP_PX = 28;
const TOP_BELOW_TITLEBAR_PX = 56;
/** Under the tab's glass. */
export const STAGE_VIDEO_TAB_BOTTOM_PX = 28;
/** The glass's own padding round the board (pt-5 pb-1 in TablatureSection). */
const GLASS_PADDING_PX = 24;
/** Between the player and the glass: the screen's frame, and room for the light on the glass's edge. */
const GAP_PX = 36;
/** Wider than this and there is no wall left beside it for the cases and the score. */
const MAX_WIDTH_SHARE = 0.52;
/** YouTube recommends at least 480 × 270 for a 16:9 player and allows no less than 200 × 200. */
const GOOD_HEIGHT_PX = 270;
const MIN_HEIGHT_PX = 200;
/** On a low window the tab gives way to the video, down to this. */
const TAB_MIN_PX = 160;

export interface StageVideoLayout {
  /** The player, in px from the window's corner. */
  video: { left: number; top: number; width: number; height: number };
  /** The board's height under it. */
  tabHeight: number;
}

export function stageVideoLayout(
  windowWidth: number,
  windowHeight: number,
  belowTitlebar: boolean,
): StageVideoLayout {
  const top = belowTitlebar ? TOP_BELOW_TITLEBAR_PX : TOP_PX;
  const free = windowHeight - top - GAP_PX - GLASS_PADDING_PX - STAGE_VIDEO_TAB_BOTTOM_PX;
  const tabHeight = Math.max(TAB_MIN_PX, Math.min(stageVideoTabHeight(windowWidth), free - GOOD_HEIGHT_PX));
  const room = free - tabHeight;
  const height = Math.round(
    Math.max(MIN_HEIGHT_PX, Math.min(room, (windowWidth * MAX_WIDTH_SHARE * 9) / 16)),
  );
  const width = Math.round((height * 16) / 9);
  return {
    video: {
      left: Math.round((windowWidth - width) / 2),
      top: Math.round(top + Math.max(0, room - height) / 2),
      width,
      height,
    },
    tabHeight,
  };
}

/**
 * `--video-side` is the free column beside the video, for whatever belongs to
 * it but may not lie on it (ChallengeVideo's notes).
 */
type VideoStyle = CSSProperties & { "--video-side": string };

export const stageVideoStyle = ({ video }: StageVideoLayout): VideoStyle => ({
  ...video,
  "--video-side": `${video.left}px`,
});

const subscribeToResize = (onChange: () => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};
const windowSize = () => `${window.innerWidth}x${window.innerHeight}`;
const noSize = () => "";

/** The layout for this window, following it; null while `enabled` is off. */
export function useStageVideoLayout(enabled: boolean): StageVideoLayout | null {
  const { isElectron } = useElectronWindowControls();
  const size = useSyncExternalStore(subscribeToResize, enabled ? windowSize : noSize, noSize);
  return useMemo(() => {
    if (!size) return null;
    const [width, height] = size.split("x").map(Number);
    return stageVideoLayout(width, height, isElectron);
  }, [size, isElectron]);
}
