import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import type {
  BackingAlignment,
  BackingTrackAssignment,
} from "feature/backingTrack/types/backingTrack.types";
import {
  DEFAULT_ALIGNMENT,
  DEFAULT_STEM,
} from "feature/backingTrack/types/backingTrack.types";
import { tabBackingKey } from "feature/backingTrack/utils/tabBackingKey";
import { ensureSongPackRecording } from "feature/songPack/services/songPackBridge";
import { isSongPackTab } from "feature/songPack/utils/songPackFiles";
import type { ParsedGp } from "feature/songs/services/gp5Parser.service";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import {
  fetchGpFileAsFile,
  getUserGpFiles,
  type UserGpFile,
} from "feature/songs/services/userGpFiles.service";
import { getAllUserSongProgress } from "feature/songs/services/userSongProgress.service";

import { buildTabTimeline, type TabTimeline } from "../utils/tabTimeline";

/**
 * Where a tab's recording and its sync live: the desktop's per-machine store,
 * under the tab's own key (tabBackingKey). A song the tab is pinned to reads
 * the same entry, so there is one sync per tab and nothing to keep in step.
 */

export interface TabForSync {
  file: UserGpFile;
  parsed: ParsedGp;
  timeline: TabTimeline;
  key: string;
  assignment: BackingTrackAssignment | null;
  /** Every tab of the player, id → name, to say which one a song would lose. */
  tabNames: Record<string, string>;
}

/**
 * Recordings used to be kept per song. A tab with none of its own takes the
 * one a song using it already has, synced and all, the first time it opens.
 */
async function adoptSongRecording(
  userId: string,
  fileId: string,
  key: string,
): Promise<BackingTrackAssignment | null> {
  const api = getBackingTrackApi();
  if (!api) return null;
  const progress = await getAllUserSongProgress(userId).catch(() => []);
  for (const entry of progress) {
    if (entry.gpFileId !== fileId) continue;
    const songs = await api.getAssignment(entry.songId).catch(() => null);
    if (!songs?.stems?.length) continue;
    const { updatedAt: _updatedAt, ...copy } = songs;
    return api.saveAssignment(key, copy).catch(() => null);
  }
  return null;
}

export async function loadTabForSync(
  userId: string,
  fileId: string,
): Promise<TabForSync> {
  const files = await getUserGpFiles(userId);
  const file = files.find((entry) => entry.id === fileId);
  if (!file) throw new Error("not-found");
  const raw = await fetchGpFileAsFile(file.downloadUrl, file.name);
  const parsed = await parseTabFile(raw);
  const key = tabBackingKey(file.id);
  const api = getBackingTrackApi();
  let assignment: BackingTrackAssignment | null = null;
  if (api) {
    // A tab that came with its recording has it in place, already lined up.
    if (isSongPackTab(raw.name))
      await ensureSongPackRecording(raw, key).catch(() => false);
    assignment = await api.getAssignment(key).catch(() => null);
    if (!assignment?.stems?.length)
      assignment =
        (await adoptSongRecording(userId, file.id, key)) ?? assignment;
  }
  return {
    file,
    parsed,
    timeline: buildTabTimeline(parsed),
    key,
    assignment,
    tabNames: Object.fromEntries(files.map((entry) => [entry.id, entry.name])),
  };
}

/** A recording put under a tab, with where the tool thinks the tab sits in it. */
export async function setTabRecording(
  key: string,
  trackId: string,
  alignment: Pick<BackingAlignment, "offsetMs" | "sourceBpm" | "tempoAnchors">,
): Promise<BackingTrackAssignment | null> {
  const api = getBackingTrackApi();
  if (!api) return null;
  return api.saveAssignment(key, {
    stems: [{ trackId, ...DEFAULT_STEM }],
    ...alignment,
    volume: DEFAULT_ALIGNMENT.volume,
    muted: false,
  });
}

export async function saveTabSync(
  key: string,
  alignment: Pick<BackingAlignment, "offsetMs" | "sourceBpm" | "tempoAnchors">,
): Promise<BackingTrackAssignment | null> {
  const api = getBackingTrackApi();
  if (!api) return null;
  return api.saveAssignment(key, alignment);
}

export async function restoreTabRecording(
  key: string,
  previous: BackingTrackAssignment,
): Promise<BackingTrackAssignment | null> {
  const api = getBackingTrackApi();
  if (!api) return null;
  const { updatedAt: _updatedAt, ...copy } = previous;
  return api.saveAssignment(key, copy);
}

export async function removeTabRecording(key: string): Promise<void> {
  await getBackingTrackApi()?.clearAssignment(key);
}

/** A recording is there and someone (or the tool) placed the tab in it. */
export const isAssignmentSynced = (
  assignment: BackingTrackAssignment | null | undefined,
): boolean =>
  !!assignment?.stems?.length &&
  (!!assignment.tempoAnchors?.length || assignment.offsetMs !== 0);

/**
 * Every tab's recording status, for the My Tabs list.
 *
 * A song package carries its recording and its timing, but it only lands
 * under the tab the first time the tab is opened — so the list would offer to
 * add a recording a package already has. A package with nothing under it yet
 * gets its recording put in place here, once.
 */
export async function readTabRecordingStatus(
  files: Pick<UserGpFile, "id" | "name" | "downloadUrl">[],
): Promise<Record<string, "synced" | "unsynced">> {
  const api = getBackingTrackApi();
  if (!api) return {};
  const statusOf = (assignment: BackingTrackAssignment | null) =>
    !assignment?.stems?.length
      ? null
      : isAssignmentSynced(assignment)
        ? ("synced" as const)
        : ("unsynced" as const);
  const out: Record<string, "synced" | "unsynced"> = {};
  const packs: typeof files = [];
  await Promise.all(
    files.map(async (file) => {
      const status = statusOf(
        await api.getAssignment(tabBackingKey(file.id)).catch(() => null),
      );
      if (status) out[file.id] = status;
      else if (isSongPackTab(file.name)) packs.push(file);
    }),
  );
  // One at a time: each is a file read and a write to the store.
  for (const file of packs) {
    const key = tabBackingKey(file.id);
    const placed = await fetchGpFileAsFile(file.downloadUrl, file.name)
      .then((raw) => ensureSongPackRecording(raw, key))
      .catch(() => false);
    if (!placed) continue;
    const status = statusOf(await api.getAssignment(key).catch(() => null));
    if (status) out[file.id] = status;
  }
  return out;
}

/**
 * Which of these tabs have a recording on this computer — the song board's
 * "backing track" cell. Read-only on purpose: unlike readTabRecordingStatus it
 * never unpacks a song package, a list of songs must not start file work.
 */
export async function readTabsWithRecording(fileIds: string[]): Promise<string[]> {
  const api = getBackingTrackApi();
  if (!api) return [];
  const found = await Promise.all(
    fileIds.map(async (fileId) => {
      const assignment = await api.getAssignment(tabBackingKey(fileId)).catch(() => null);
      return assignment?.stems?.length ? fileId : null;
    }),
  );
  return found.filter((fileId): fileId is string => fileId !== null);
}
