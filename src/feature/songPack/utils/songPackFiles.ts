import type { SongPackTab } from "../types/songPack.types";

/** How the desktop app stores an imported song's tab in its local GP library. */
export const SONG_PACK_TAB_EXTENSION = ".rqpack";

export const isSongPackTab = (fileName: string | null | undefined): boolean =>
  !!fileName?.toLowerCase().endsWith(SONG_PACK_TAB_EXTENSION);

/** Thrown where a song package is about to leave the computer it was imported on. */
export class SongPackLocalOnlyError extends Error {
  constructor() {
    super("A song package stays on this computer and can't be uploaded or shared.");
    this.name = "SongPackLocalOnlyError";
  }
}

export async function readSongPackTab(file: File): Promise<SongPackTab> {
  const tab = JSON.parse(await file.text()) as Partial<SongPackTab> | null;
  if (!tab || !Array.isArray(tab.parts) || tab.parts.length === 0) {
    throw new Error("Not a song package tab");
  }
  return {
    format: tab.format ?? 1,
    title: tab.title ?? "",
    artist: tab.artist ?? "",
    lengthSec: tab.lengthSec ?? 0,
    parts: tab.parts,
    audioTrackId: typeof tab.audioTrackId === "string" ? tab.audioTrackId : null,
  };
}
