import type { AudioTrackConfig } from "feature/exercisePlan/hooks/useTablatureAudio";
import { useTablatureAudio } from "feature/exercisePlan/hooks/useTablatureAudio";
import { useMemo } from "react";

import type { JamTrack } from "../types/jam.types";
import { buildJamBacking, JAM_DEFAULT_BPM } from "../utils/jamBacking";

/** The level a session's backing starts at, so the band sounds the same here. */
const BAND_VOLUME = 0.8;

/**
 * The generated band, playing a track on the page, in a loop. Mounted only
 * while it plays: unmounting closes its audio, so Stop is silence at once.
 * It shows nothing — no chord, bar or note being played (see the guide's
 * "ears" page): finding your place in the track is what the path trains.
 */
export const JamBand = ({ track }: { track: JamTrack }) => {
  const barsKey = track.bars.join("|");
  const backing = useMemo(
    () => buildJamBacking(track),
    // The band changes with what it plays, not with a ticked step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [track.id, track.name, barsKey, track.bpm, track.style],
  );
  const tracks = useMemo<AudioTrackConfig[]>(
    () => backing?.tracks.map((part) => ({ ...part, volume: BAND_VOLUME, isMuted: false })) ?? [],
    [backing],
  );

  useTablatureAudio({
    tracks,
    bpm: track.bpm ?? JAM_DEFAULT_BPM,
    isPlaying: tracks.length > 0,
    startTime: null,
    // Only the band plays: none of the sampled instruments are needed.
    disabled: true,
  });

  return null;
};
