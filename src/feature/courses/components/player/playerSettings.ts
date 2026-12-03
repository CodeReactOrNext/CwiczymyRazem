import { MAX_RATE, MIN_RATE } from "./mediaEngine";

/** What the player keeps from one lesson to the next, and from one visit to the next. */
export interface PlayerSettings {
  rate: number;
  mirrored: boolean;
  metronome: boolean;
  /** The video across the whole page, the panel under it. */
  wide: boolean;
  /** A second's rest before the loop starts again, to get the hands back in place. */
  loopGap: boolean;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  rate: 1,
  mirrored: false,
  metronome: false,
  wide: false,
  loopGap: false,
};

const STORAGE_KEY = "rq_course_player_settings_v1";

/**
 * The settings the player last left. The metronome always starts off: a click
 * that sounds on its own when a lesson opens would be a surprise.
 */
export const readStoredSettings = (): PlayerSettings => {
  if (typeof window === "undefined") return DEFAULT_PLAYER_SETTINGS;
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<PlayerSettings>;
    const rate = typeof stored.rate === "number" && stored.rate >= MIN_RATE && stored.rate <= MAX_RATE ? stored.rate : 1;
    return {
      ...DEFAULT_PLAYER_SETTINGS,
      rate,
      mirrored: stored.mirrored === true,
      wide: stored.wide === true,
      loopGap: stored.loopGap === true,
    };
  } catch {
    return DEFAULT_PLAYER_SETTINGS;
  }
};

export const storeSettings = (settings: PlayerSettings) => {
  try {
    const { rate, mirrored, wide, loopGap } = settings;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ rate, mirrored, wide, loopGap }));
  } catch {
    // Storage blocked: the settings just won't be remembered.
  }
};
