import type { UserGpFile } from "feature/songs/services/userGpFiles.service";

/** A folder inside a linked folder of tabs. */
export interface TabFolderEntry {
  name: string;
  /** Its path inside the linked folder, "/"-separated. */
  dir: string;
  /** Tabs anywhere under it. */
  tabCount: number;
}

type FolderFile = Pick<UserGpFile, "name" | "tabFolder">;

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const inLinkedFolder = (file: FolderFile, folderId: string) => file.tabFolder?.folderId === folderId;

/** The folders right under `dir` of a linked folder, each with the tabs under it. */
export function childFolders(files: FolderFile[], folderId: string, dir: string): TabFolderEntry[] {
  const prefix = dir ? `${dir}/` : "";
  const counts = new Map<string, number>();
  for (const file of files) {
    if (!inLinkedFolder(file, folderId)) continue;
    const fileDir = file.tabFolder!.dir;
    if (!fileDir.startsWith(prefix) || fileDir.length === prefix.length) continue;
    const name = fileDir.slice(prefix.length).split("/")[0];
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, tabCount]) => ({ name, dir: `${prefix}${name}`, tabCount }))
    .sort((a, b) => byName.compare(a.name, b.name));
}

/** The tabs right in `dir` of a linked folder, by name. */
export function filesInDir<T extends FolderFile>(files: T[], folderId: string, dir: string): T[] {
  return files
    .filter((file) => inLinkedFolder(file, folderId) && file.tabFolder!.dir === dir)
    .sort((a, b) => byName.compare(a.name, b.name));
}

/** "A/B" as the breadcrumb steps down to it: A, then A/B. */
export function dirTrail(dir: string): { name: string; dir: string }[] {
  if (!dir) return [];
  const parts = dir.split("/");
  return parts.map((name, index) => ({ name, dir: parts.slice(0, index + 1).join("/") }));
}

/** Names of a cloud folder and the folders above it, outermost first. */
export function folderTrailNames(
  folderId: string | null,
  folders: { id: string; name: string; parentId?: string | null }[],
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let cursor = folders.find((folder) => folder.id === folderId);
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    names.unshift(cursor.name);
    const parentId = cursor.parentId;
    cursor = parentId ? folders.find((folder) => folder.id === parentId) : undefined;
  }
  return names;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Every word of the query is somewhere in the text, case and accents aside. */
export function matchesTabQuery(text: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const haystack = fold(text);
  return words.every((word) => haystack.includes(word));
}

/** Sorts search results by name. */
export const compareTabNames = (a: { name: string }, b: { name: string }) => byName.compare(a.name, b.name);
