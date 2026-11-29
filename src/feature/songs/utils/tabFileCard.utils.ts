import type { ParsedGp } from "feature/songs/services/gp5Parser.service";

/**
 * What a My Tabs card shows that the file list itself doesn't carry: a title
 * and an artist out of the file name, and the parts inside the tab.
 */

export interface TabPart {
  name: string;
  type: ParsedGp["tracks"][number]["trackType"];
}

const EXTENSION = /\.[a-z0-9]{2,6}$/i;
const ARTIST_SEPARATOR = /\s+[-–—]\s+/;

/** "Artist - Title.gp5" → the two apart; a name with no dash is all title. */
export function splitTabName(fileName: string): { title: string; artist: string | null } {
  const base = fileName.replace(EXTENSION, "").trim();
  const cut = base.match(ARTIST_SEPARATOR);
  if (!cut || cut.index === undefined) return { title: base, artist: null };
  const artist = base.slice(0, cut.index).trim();
  const title = base.slice(cut.index + cut[0].length).trim();
  if (!artist || !title) return { title: base, artist: null };
  return { title, artist };
}

export const partsOf = (parsed: ParsedGp): TabPart[] =>
  parsed.tracks.map((track, index) => ({
    name: track.name.trim() || `Track ${index + 1}`,
    type: track.trackType,
  }));

/** The first few parts to print on the card, and how many are left out. */
export function visibleParts(parts: TabPart[], max = 3): { shown: TabPart[]; hidden: number } {
  const shown = parts.slice(0, max);
  return { shown, hidden: parts.length - shown.length };
}
