// Injected by the Electron preload (electron/preload.js) as window.tabFolders.
// Folders of Guitar Pro files on this computer, linked to My Shelf and read in
// place: nothing is copied or uploaded, and the page names tabs by id, never by
// path. Desktop only; older desktop builds without it simply don't offer it.

/** Why a previewed folder can't be linked. */
export type TabFolderProblem = "already-linked" | "inside-linked" | "holds-linked";

/** A folder previewed before it is linked. */
export interface TabFolderScan {
  scanId: string;
  name: string;
  tabCount: number;
  /** Its top-level folders and the tabs under each, sorted by name. */
  folders: { name: string; tabCount: number }[];
  /** Tabs right in the folder, outside any of its subfolders. */
  looseCount: number;
  problem: TabFolderProblem | null;
  /** The linked folder the problem is about. */
  otherFolder: string | null;
}

export interface LinkedTabFolder {
  id: string;
  name: string;
  /** False while its disk isn't there (unplugged, not mounted). */
  available: boolean;
  tabCount: number;
  /** Its top-level folders. */
  folderCount: number;
}

/** One tab in a linked folder. */
export interface TabFolderFile {
  /** What a song keeps when the tab is pinned to it: survives edits, renames and moves. */
  id: string;
  /** The linked folder it is in. */
  folderId: string;
  name: string;
  /** Its folder inside the linked one, "/"-separated; "" when it sits right in it. */
  dir: string;
  size: number;
  /** ms since epoch */
  modifiedAt: number;
}

export interface TabFolderFileData {
  id: string;
  name: string;
  /** Node Buffer on the main-process side; arrives as a Uint8Array in the renderer. */
  data: Uint8Array;
}

export interface TabFoldersApi {
  isAvailable: true;
  pickFolder: () => Promise<TabFolderScan | null>;
  addScanned: (scanId: string) => Promise<LinkedTabFolder>;
  list: () => Promise<{ folders: LinkedTabFolder[]; files: TabFolderFile[] }>;
  remove: (id: string) => Promise<void>;
  findFile: (fileId: string) => Promise<{ id: string; name: string } | null>;
  readFile: (fileId: string) => Promise<TabFolderFileData | null>;
  /** Opens the tab in the system's app for it (Guitar Pro); false when it is gone. */
  openFile: (fileId: string) => Promise<boolean>;
  showFile: (fileId: string) => Promise<boolean>;
  showFolder: (id: string) => Promise<boolean>;
}

declare global {
  interface Window {
    tabFolders?: TabFoldersApi;
  }
}

export {};
