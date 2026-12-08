import type { ChallengePlayAlong } from "feature/challenges/types/challenge.types";
import type { SyncState } from "feature/tabSync/utils/syncState";
import { stateFromAlignment, tabTempoState } from "feature/tabSync/utils/syncState";
import type { TabTimeline } from "feature/tabSync/utils/tabTimeline";

/**
 * What the sync tool remembers about a challenge's video on this computer
 * between visits, until it is saved to the song: the bars placed by ear, and
 * how much later the video starts than a recording on disk.
 */

export interface VideoSync {
  state: SyncState;
  /** Beats a person placed; the other pins are the tab's own tempo changes, or the tool's. */
  placed: number[];
  /** Nobody synced this song yet: the tab just lies there at its own tempo. */
  isFresh?: boolean;
}

type StoredVideoSync = VideoSync & { savedAt: number };

const syncKey = (playAlong: ChallengePlayAlong) =>
  `rq_challenge_sync_${playAlong.youtubeId}_${playAlong.fingerprint}`;
const shiftKey = (youtubeId: string, trackId: string) => `rq_challenge_shift_${youtubeId}_${trackId}`;

const readItem = (key: string): unknown => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const writeItem = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // No storage: it only lasts as long as the tool is open.
  }
};

export const saveVideoDraft = (playAlong: ChallengePlayAlong, sync: VideoSync) =>
  writeItem(syncKey(playAlong), { ...sync, savedAt: Date.now() } satisfies StoredVideoSync);

const isStoredSync = (value: unknown): value is StoredVideoSync => {
  const stored = value as Partial<StoredVideoSync> | null;
  return (
    !!stored &&
    typeof stored.savedAt === "number" &&
    Array.isArray(stored.placed) &&
    Array.isArray(stored.state?.anchors) &&
    Number.isFinite(stored.state?.offsetSec) &&
    Number.isFinite(stored.state?.bpm)
  );
};

/**
 * Where syncing to the video by ear starts: the bars placed here last time,
 * unless the song was saved since; else the song's own sync; else the tab at
 * its own tempo from the video's 0:00, with nothing placed.
 */
export const openVideoSync = (
  playAlong: ChallengePlayAlong,
  timeline: TabTimeline,
  stored: unknown = readItem(syncKey(playAlong)),
): VideoSync => {
  if (isStoredSync(stored) && stored.savedAt > playAlong.updatedAt) {
    return { state: stored.state, placed: stored.placed };
  }
  if (playAlong.tempoAnchors?.length) {
    const state = stateFromAlignment(
      { offsetMs: playAlong.offsetMs, sourceBpm: playAlong.bpm, tempoAnchors: playAlong.tempoAnchors },
      timeline.totalBeats,
    );
    return { state, placed: [0, ...state.anchors.map((anchor) => anchor.beat)] };
  }
  // A start tapped in Links counts; 0 is what a song nobody synced has.
  const isFresh = playAlong.offsetMs === 0;
  return { state: tabTempoState(timeline, playAlong.offsetMs / 1000), placed: isFresh ? [] : [0], isFresh };
};

export const readVideoShiftMs = (youtubeId: string, trackId: string): number => {
  const value = readItem(shiftKey(youtubeId, trackId));
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
};
export const saveVideoShiftMs = (youtubeId: string, trackId: string, shiftMs: number) =>
  writeItem(shiftKey(youtubeId, trackId), shiftMs);
