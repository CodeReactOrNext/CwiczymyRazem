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

/** The speeds the player offers. YouTube supports all of them too. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;
