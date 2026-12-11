import { useEffect, useState } from "react";
import { create } from "zustand";

interface StageModeStore {
  /** The player asked for the stage. Whether it is on screen is the session view's call. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** The session plays to a video; whoever mounts its player says so (ChallengeVideo). */
  hasVideo: boolean;
  setHasVideo: (hasVideo: boolean) => void;
  /** The video's place in the page (VideoRunPanel), which the player is put into. */
  videoHost: HTMLElement | null;
  setVideoHost: (videoHost: HTMLElement | null) => void;
  /** Start was pressed and the tab waits for the video: it loads, or an ad plays first. */
  isVideoStarting: boolean;
  setVideoStarting: (isVideoStarting: boolean) => void;
  /** Takes the paused tab back to its start; null while there is nowhere to go back from (TablatureSection). */
  toStart: (() => void) | null;
  setToStart: (toStart: (() => void) | null) => void;
}

/**
 * Stage mode: the session drops everything but the tab and the score and puts
 * them in a room, under the video it plays to where there is one. Desktop only —
 * the phone session has its own full screen. Not persisted: every session opens
 * the ordinary way.
 */
export const useStageModeStore = create<StageModeStore>((set) => ({
  on: false,
  setOn: (on) => set({ on }),
  hasVideo: false,
  setHasVideo: (hasVideo) => set({ hasVideo }),
  videoHost: null,
  setVideoHost: (videoHost) => set({ videoHost }),
  isVideoStarting: false,
  setVideoStarting: (isVideoStarting) => set({ isVideoStarting }),
  toStart: null,
  setToStart: (toStart) => set({ toStart }),
}));

/** The stage tab is cut to the screen's width, not to the page: a share of it… */
const TAB_SHARE = 0.2;
/** …and more of it where the window is tall enough to keep the wall over the glass in sight. */
const TAB_SHARE_TALL = 0.225;
/** A tab this much of the window's height still leaves the guitars' cases whole. */
const TAB_HEIGHT_SHARE = 0.4;
export const STAGE_TAB_MIN_PX = 220;
/** Its most, before the floor is added. */
export const STAGE_TAB_MAX_PX = 500;
/** Over the tab of a session that plays to a video, the room is the video's. */
export const STAGE_VIDEO_TAB_MAX_PX = 440;

/** Under the board, on the glass: the strip the room's keys come up in. */
export const STAGE_GLASS_BOTTOM_PX = 48;
/** The floor the glass once stood off, as a share of the window's height… */
const FLOOR_SHARE = 0.08;
/** …and what of it the keys' strip keeps. The rest is the board's, so the glass's top stays where it was. */
const FLOOR_KEPT_PX = 44;

const clampTab = (height: number, max: number) => Math.round(Math.min(max, Math.max(STAGE_TAB_MIN_PX, height)));

export const stageTabHeight = (windowWidth: number, windowHeight: number) =>
  clampTab(
    Math.max(windowWidth * TAB_SHARE, Math.min(windowWidth * TAB_SHARE_TALL, windowHeight * TAB_HEIGHT_SHARE)),
    STAGE_TAB_MAX_PX,
  ) + Math.max(0, Math.round(windowHeight * FLOOR_SHARE) - FLOOR_KEPT_PX);

/** The tallest the board gets under a video. */
export const stageVideoTabHeight = (windowWidth: number) => clampTab(windowWidth * TAB_SHARE, STAGE_VIDEO_TAB_MAX_PX);

/** Height of the board on the stage; follows the window. */
export function useStageTabHeight(enabled: boolean): number {
  const [height, setHeight] = useState(() =>
    typeof window === "undefined" ? STAGE_TAB_MIN_PX : stageTabHeight(window.innerWidth, window.innerHeight),
  );
  useEffect(() => {
    if (!enabled) return undefined;
    const measure = () => setHeight(stageTabHeight(window.innerWidth, window.innerHeight));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [enabled]);
  return height;
}

