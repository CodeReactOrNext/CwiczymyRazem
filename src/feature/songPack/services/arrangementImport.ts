import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import type { LocalGpFileMeta } from "types/gpLibrary";

import { buildSongPackTab, isArrangementXml, parseArrangementXml } from "../utils/arrangementXml";
import { SONG_PACK_TAB_EXTENSION } from "../utils/songPackFiles";

/**
 * Imports a song from its arrangement XML files and recording, dropped
 * together (or as their folder). The tab goes into the local GP library as an
 * .rqpack, the recording into the backing tracks. Desktop only: neither ever
 * leaves the player's computer.
 */

/** What the desktop backing-track library plays (electron/backingTrackStore.js). */
export const ARRANGEMENT_AUDIO_EXTENSIONS = [".ogg", ".oga", ".opus", ".mp3", ".wav", ".flac", ".m4a", ".aac", ".webm"];

export const isArrangementAudio = (fileName: string | null | undefined): boolean => {
  const name = fileName?.toLowerCase() ?? "";
  return ARRANGEMENT_AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext));
};

export type ArrangementImportFailure = "desktop_only" | "no_arrangement";

export class ArrangementImportError extends Error {
  constructor(public readonly reason: ArrangementImportFailure, message: string) {
    super(message);
    this.name = "ArrangementImportError";
  }
}

export interface ImportedArrangement {
  /** The tab, as an entry of the local GP library: attach it like a GP file. */
  file: LocalGpFileMeta;
  /** No recording came with the files, or it could not be stored. */
  audioMissing: boolean;
}

const gpLibrary = () => (typeof window !== "undefined" && window.gpLibrary?.isAvailable ? window.gpLibrary : null);

export const isArrangementImportAvailable = (): boolean => gpLibrary() !== null && getBackingTrackApi() !== null;

/** A file name both Windows and macOS accept. */
const fileLabel = (text: string) =>
  text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

/** True when the files include something this importer reads. */
export const hasArrangementXml = (files: readonly File[]): boolean => files.some((file) => isArrangementXml(file.name));

export async function importArrangement(
  files: readonly File[],
  { folderId = null }: { folderId?: string | null } = {},
): Promise<ImportedArrangement> {
  const library = gpLibrary();
  const backing = getBackingTrackApi();
  if (!library || !backing) throw new ArrangementImportError("desktop_only", "Arrangement files only open in the desktop app.");

  const xmlFiles = files.filter((file) => isArrangementXml(file.name));
  const parts = (await Promise.all(xmlFiles.map(async (file) => parseArrangementXml(await file.text(), file.name))))
    .filter((part) => part !== null);
  if (parts.length === 0) throw new ArrangementImportError("no_arrangement", "No guitar or bass arrangement in these files.");

  const tab = buildSongPackTab(parts);
  const label = fileLabel(tab.artist && tab.title ? `${tab.artist} - ${tab.title}` : tab.title)
    || fileLabel(xmlFiles[0].name.replace(/\.[^.]+$/, ""))
    || "Song";

  // A folder can carry a short preview clip next to the song: the song is the bigger one.
  const recording = files
    .filter((file) => isArrangementAudio(file.name))
    .sort((a, b) => b.size - a.size)[0];

  let audioTrackId: string | null = null;
  const path = recording ? backing.pathForFile(recording) : null;
  if (path) {
    const [result] = await backing.importPaths([path]);
    if (result?.ok) audioTrackId = result.track.id;
  }

  try {
    const stored = JSON.stringify({ ...tab, audioTrackId });
    const data = new TextEncoder().encode(stored);
    const file = await library.saveFile(
      `${label}${SONG_PACK_TAB_EXTENSION}`,
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      folderId,
    );
    return { file, audioMissing: audioTrackId === null };
  } catch (error) {
    // No tab, so nothing would ever play this recording.
    if (audioTrackId) await backing.deleteTrack(audioTrackId);
    throw error;
  }
}
