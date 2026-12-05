import type { JamTrack } from "../types/jam.types";

/**
 * Whether a track can play on this device: a band needs chords, a video its
 * id, and a file the desktop app, where its audio is kept.
 */
export const isPlayableHere = (track: JamTrack, localAudio: boolean): boolean => {
  if (track.source === "generate") return track.bars.length > 0;
  if (track.source === "youtube") return !!track.youtubeId;
  return localAudio;
};
