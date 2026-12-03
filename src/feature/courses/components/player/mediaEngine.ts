/** What the lesson controls can ask of whatever is playing the video. */
export interface MediaHandle {
  play: () => void;
  pause: () => void;
  /** Jumps to a position in seconds. */
  seek: (seconds: number) => void;
}

/** What a video engine is given, whether it plays a local file or a YouTube video. */
export interface MediaEngineProps {
  /** Where to start, in seconds: the position the player stopped at last time. */
  startAt: number;
  /** Play as soon as the video is ready, without waiting for a press. */
  autoPlay: boolean;
  /** Playback speed, 1 = normal. */
  rate: number;
  /** Flipped left to right, so the teacher's hands read like the player's own. */
  mirrored: boolean;
  onReady: (durationSec: number) => void;
  onTime: (seconds: number) => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onEnded: () => void;
  onError: () => void;
}

/** The speeds one press away. Any speed between MIN_RATE and MAX_RATE can be set on the slider. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;

export const MIN_RATE = 0.25;
export const MAX_RATE = 1.5;
/** A file slows down in 5% steps; YouTube rounds to its own quarters. */
export const RATE_STEP_FILE = 0.05;
export const RATE_STEP_YOUTUBE = 0.25;

/** A speed on the slider's grid, without float dust: 0.8500000001 → 0.85. */
export const snapRate = (rate: number, step: number): number => {
  const snapped = Math.round(rate / step) * step;
  return Math.round(Math.min(MAX_RATE, Math.max(MIN_RATE, snapped)) * 100) / 100;
};
