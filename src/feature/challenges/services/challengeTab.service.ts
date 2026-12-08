import type {
  ChallengePlayAlong,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import { findMatchingTrack } from "feature/challenges/utils/tabFingerprint";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import {
  fetchGpFileAsFile,
  getUserGpFiles,
  saveUserGpFile,
  type UserGpFile,
} from "feature/songs/services/userGpFiles.service";

/**
 * The linked tab of a challenge song in the admin's own My Tabs, which is
 * where the tab sync tool opens tabs from. Told by its notes, never by name
 * alone: pins made on another version of the tab would fit nobody's file.
 */

const KEY_PREFIX = "rq_challenge_tab_";

const readRemembered = (fingerprint: string): string | null => {
  try {
    return window.localStorage.getItem(KEY_PREFIX + fingerprint);
  } catch {
    return null;
  }
};

const remember = (fingerprint: string, fileId: string) => {
  try {
    window.localStorage.setItem(KEY_PREFIX + fingerprint, fileId);
  } catch {
    // Asked for the file again next time.
  }
};

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Tabs worth opening to look for the linked one: the remembered tab, then those named after the song. */
export const challengeTabCandidates = <T extends Pick<UserGpFile, "id" | "name">>(
  files: readonly T[],
  songTitle: string,
  rememberedId: string | null,
): T[] => {
  const title = plain(songTitle);
  const named = files.filter((file) => file.id !== rememberedId && !!title && plain(file.name).includes(title));
  return [...files.filter((file) => file.id === rememberedId), ...named];
};

const hasLinkedTrack = async (file: File, playAlong: ChallengePlayAlong) => {
  const parsed = await parseTabFile(file);
  return findMatchingTrack(parsed.tracks, playAlong.fingerprint, playAlong.trackIndex) >= 0;
};

/** The id of the linked tab in My Tabs, or null when it isn't there. */
export const findChallengeTab = async (userId: string, song: ChallengeSong): Promise<string | null> => {
  const { playAlong } = song;
  if (!playAlong) return null;
  const files = await getUserGpFiles(userId);
  for (const entry of challengeTabCandidates(files, song.title, readRemembered(playAlong.fingerprint))) {
    const isLinked = await fetchGpFileAsFile(entry.downloadUrl, entry.name)
      .then((file) => hasLinkedTrack(file, playAlong))
      .catch(() => false);
    if (!isLinked) continue;
    remember(playAlong.fingerprint, entry.id);
    return entry.id;
  }
  return null;
};

/** Puts the linked file into My Tabs and returns its id; null when the file is another tab. */
export const addChallengeTab = async (
  userId: string,
  playAlong: ChallengePlayAlong,
  file: File,
): Promise<string | null> => {
  if (!(await hasLinkedTrack(file, playAlong))) return null;
  const saved = await saveUserGpFile(userId, file);
  remember(playAlong.fingerprint, saved.id);
  return saved.id;
};
