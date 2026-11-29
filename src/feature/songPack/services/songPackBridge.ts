import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import { DEFAULT_ALIGNMENT, DEFAULT_STEM } from "feature/backingTrack/types/backingTrack.types";

import { packToTab } from "../utils/packToTab";
import { readSongPackTab } from "../utils/songPackFiles";

/**
 * Puts a package's recording under its tab for one song, already lined up.
 *
 * A package times every beat against its own recording, so the alignment a
 * player would otherwise find by ear on the Align screen is simply read off the
 * tab. Returns false when there is no recording to place — the tab still plays.
 */
export async function alignSongPackRecording(tabFile: File, songId: string): Promise<boolean> {
  const backing = getBackingTrackApi();
  if (!backing) return false;

  const pack = await readSongPackTab(tabFile);
  if (!pack.audioTrackId) return false;
  // The recording may have been deleted from the library since the import.
  const tracks = await backing.listTracks();
  if (!tracks.some((track) => track.id === pack.audioTrackId)) return false;

  const { alignment } = packToTab(pack);
  const stored = await backing.saveAssignment(songId, {
    stems: [{ trackId: pack.audioTrackId, ...DEFAULT_STEM }],
    ...alignment,
    volume: DEFAULT_ALIGNMENT.volume,
    muted: false,
  });
  return !!stored;
}

/**
 * The same, for a tab practised on its own (see tabBackingKey), but only the
 * first time: once a recording is in place, a hand-made alignment of it is
 * the player's and is kept.
 */
export async function ensureSongPackRecording(tabFile: File, key: string): Promise<boolean> {
  const backing = getBackingTrackApi();
  if (!backing) return false;
  const stored = await backing.getAssignment(key);
  if (stored?.stems?.length) return true;
  return alignSongPackRecording(tabFile, key);
}
