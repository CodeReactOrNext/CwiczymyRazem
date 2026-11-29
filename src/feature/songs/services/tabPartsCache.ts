import type { ParsedGp } from "feature/songs/services/gp5Parser.service";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { fetchGpFileAsFile, type UserGpFile } from "feature/songs/services/userGpFiles.service";
import { partsOf, type TabPart } from "feature/songs/utils/tabFileCard.utils";

/**
 * The parts inside each tab (Lead, Rhythm, Bass…), for the My Tabs list.
 *
 * They are only known once a file is parsed, so they are remembered per file
 * id on this device. A file saved on this computer is cheap to read and gets
 * parsed for the list. A cloud file is not downloaded just for its tags: its
 * parts are remembered when it is uploaded or opened.
 */

const STORAGE_KEY = "rq:tab-parts:v1";

type PartsById = Record<string, TabPart[]>;

function readAll(): PartsById {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as PartsById) : {};
  } catch {
    return {};
  }
}

function writeAll(all: PartsById): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the list just shows no parts.
  }
}

export function rememberTabParts(fileId: string, parsed: ParsedGp): TabPart[] {
  const parts = partsOf(parsed);
  writeAll({ ...readAll(), [fileId]: parts });
  return parts;
}

export async function readTabParts(
  files: Pick<UserGpFile, "id" | "name" | "downloadUrl" | "location">[],
): Promise<PartsById> {
  const all = readAll();
  const out: PartsById = {};
  let changed = false;
  // One at a time: each is a file read and a parse.
  for (const file of files) {
    if (!all[file.id] && file.location === "local") {
      const parts = await fetchGpFileAsFile(file.downloadUrl, file.name)
        .then(parseTabFile)
        .then(partsOf)
        .catch(() => null);
      if (parts) {
        all[file.id] = parts;
        changed = true;
      }
    }
    if (all[file.id]) out[file.id] = all[file.id];
  }
  // Only the files still in the library are kept.
  if (changed || Object.keys(all).length !== Object.keys(out).length) writeAll(out);
  return out;
}
