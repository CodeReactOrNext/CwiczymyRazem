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

const VIDEO_TAB_SHARE = 0.2;
export const STAGE_TAB_MIN_PX = 220;
/** Limit the board on ultrawide displays. */
export const STAGE_TAB_MAX_PX = 440;
/** Over the tab of a session that plays to a video, the room is the video's. */
export const STAGE_VIDEO_TAB_MAX_PX = 440;

/** Under the board, on the glass: the strip the room's keys come up in. */
export const STAGE_GLASS_BOTTOM_PX = 64;

const clampTab = (height: number, max: number) =>
  Math.round(Math.min(max, Math.max(STAGE_TAB_MIN_PX, height)));

export const stageTabHeight = (windowWidth: number, windowHeight: number) =>
  clampTab(Math.min(windowWidth * 0.18, windowHeight * 0.33), STAGE_TAB_MAX_PX);

/** The tallest the board gets under a video. */
export const stageVideoTabHeight = (windowWidth: number) =>
  clampTab(windowWidth * VIDEO_TAB_SHARE, STAGE_VIDEO_TAB_MAX_PX);

/** The score over the glass, its margin included (StageScore). */
export const stageScoreSpace = (height: number) => ({
  height: Math.min(186, Math.max(90, height * 0.16)),
  gap: Math.max(12, Math.min(height * 0.135, height - 520)),
});

function measureStage() {
  const height = typeof window === "undefined" ? 0 : window.innerHeight;
  const width = typeof window === "undefined" ? 0 : window.innerWidth;
  const tab = stageTabHeight(width, height);
  const score = stageScoreSpace(height);
  // Without a cover, centre the score between the guitar cases.
  const centeredGap = Math.max(
    score.gap,
    height * 0.7 - tab - STAGE_GLASS_BOTTOM_PX - 20 - score.height / 2,
  );
  return { tab, score: { ...score, centeredGap } };
}

export function useStageLayout(enabled: boolean) {
  const [layout, setLayout] = useState(measureStage);
  useEffect(() => {
    if (!enabled) return undefined;
    const measure = () => setLayout(measureStage());
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [enabled]);
  return layout;
}
