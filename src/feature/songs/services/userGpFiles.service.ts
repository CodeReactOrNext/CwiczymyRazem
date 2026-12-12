import { isSongPackTab, SongPackLocalOnlyError } from "feature/songPack/utils/songPackFiles";
import { isGpFile } from "feature/songs/services/gp5Parser.service";
import { getIdToken } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import type { GpLibraryApi, LocalGpFileMeta } from "types/gpLibrary";
import type { LinkedTabFolder, TabFolderFile, TabFoldersApi } from "types/tabFolders";
import { auth,db, storage } from "utils/firebase/client/firebase.utils";

/** Maximum number of GP files a user may keep in their cloud library (root + all folders combined). */
export const MAX_USER_GP_FILES = 50;

/** Maximum size (bytes) allowed for a single GP file upload to the cloud. */
export const MAX_GP_FILE_SIZE_BYTES = 1.5 * 1024 * 1024;

/**
 * Where a file lives. "local" files are saved by the desktop app on the user's
 * computer (electron/gpFileStore.js): no size or count cap, but they never sync,
 * so they don't exist on the web or on another machine. "folder" files sit in a
 * folder of the player's own that the desktop app reads in place
 * (electron/tabFolderStore.js): also this computer only, and never moved or
 * deleted from here.
 */
export type GpFileLocation = "cloud" | "local" | "folder";

export interface UserGpFile {
  id: string;
  name: string;
  downloadUrl: string;
  storagePath: string;
  uploadedAt: Date;
  size: number;
  folderId: string | null;
  location: GpFileLocation;
  /** For a "folder" file: the linked folder and its folder inside that one ("" = right in it). */
  tabFolder?: { folderId: string; dir: string };
}

export interface UploadUserGpFileOptions {
  folderId?: string | null;
  onProgress?: (p: { progress: number }) => void;
}

/** Stands in for a downloadUrl on local files, so everything that passes urls around keeps working. */
const LOCAL_GP_URL_PREFIX = "local-gp://";
/** The same for tabs in a linked folder. */
const TAB_FOLDER_URL_PREFIX = "tab-folder://";

const getGpLibraryApi = (): GpLibraryApi | null => {
  if (typeof window === "undefined") return null;
  return window.gpLibrary?.isAvailable ? window.gpLibrary : null;
};

/** True in a desktop build that saves GP files locally (and so without the cloud caps). */
export const isLocalGpLibraryAvailable = (): boolean => getGpLibraryApi() !== null;

/** The desktop bridge to linked folders of tabs (electron/tabFolderStore.js), or null outside it. */
export const getTabFoldersApi = (): TabFoldersApi | null => {
  if (typeof window === "undefined") return null;
  return window.tabFolders?.isAvailable ? window.tabFolders : null;
};

/** True in a desktop build that can link a folder of tabs to the shelf. */
export const isTabFolderLibraryAvailable = (): boolean => getTabFoldersApi() !== null;

/** Ids minted by electron/tabFolderStore.js for tabs in a linked folder. */
export const isTabFolderFileId = (id: string | null | undefined): boolean => !!id?.startsWith("gpf_");

/**
 * Ids of files that live on one computer only — saved by the desktop app
 * (electron/gpFileStore.js) or in a folder it reads (electron/tabFolderStore.js).
 * Recognisable even on the web, where the file can't be read.
 */
export const isLocalGpFileId = (id: string | null | undefined): boolean =>
  !!id?.startsWith("gpl_") || isTabFolderFileId(id);

const fromLocalMeta = (meta: LocalGpFileMeta): UserGpFile => ({
  id: meta.id,
  name: meta.name,
  downloadUrl: `${LOCAL_GP_URL_PREFIX}${meta.id}`,
  storagePath: "",
  uploadedAt: new Date(meta.savedAt),
  size: meta.size,
  folderId: meta.folderId ?? null,
  location: "local",
});

const fromFolderFile = (file: TabFolderFile): UserGpFile => ({
  id: file.id,
  name: file.name,
  downloadUrl: `${TAB_FOLDER_URL_PREFIX}${file.id}`,
  storagePath: "",
  uploadedAt: new Date(file.modifiedAt),
  size: file.size,
  folderId: null,
  location: "folder",
  tabFolder: { folderId: file.folderId, dir: file.dir },
});

/**
 * Always uploads to Firebase Storage. Use this where the file must be reachable
 * from anywhere — e.g. a custom exercise, which can be shared with others.
 */
export const uploadUserGpFile = async (
  userId: string,
  file: File,
  { folderId = null, onProgress }: UploadUserGpFileOptions = {}
): Promise<UserGpFile> => {
  // Only Guitar Pro files go to the cloud. A song package's tab carries a
  // recording that stays on the computer it was imported on, and anything else
  // (an audio file, an arrangement export) has no business in storage either.
  // Every upload goes through here, so this is where that is held.
  if (isSongPackTab(file.name)) throw new SongPackLocalOnlyError();
  if (!isGpFile(file.name)) throw new Error(`"${file.name}" is not a Guitar Pro file.`);

  const fileId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const storagePath = `gp5-files/${userId}/${fileId}/${file.name}`;
  const fileRef = ref(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, file);
    task.on(
      "state_changed",
      (snap) => onProgress?.({ progress: Math.round((snap.bytesTransferred / snap.totalBytes) * 90) }),
      reject,
      () => resolve()
    );
  });

  onProgress?.({ progress: 95 });
  const downloadUrl = await getDownloadURL(fileRef);

  const docRef = await addDoc(
    collection(db, "users", userId, "gpFiles"),
    { name: file.name, downloadUrl, storagePath, uploadedAt: serverTimestamp(), size: file.size, folderId }
  );

  onProgress?.({ progress: 100 });
  return { id: docRef.id, name: file.name, downloadUrl, storagePath, uploadedAt: new Date(), size: file.size, folderId, location: "cloud" };
};

/**
 * Adds a file to the player's GP library: on this computer in the desktop app,
 * in the cloud everywhere else.
 */
export const saveUserGpFile = async (
  userId: string,
  file: File,
  options: UploadUserGpFileOptions = {}
): Promise<UserGpFile> => {
  const api = getGpLibraryApi();
  if (!api) return uploadUserGpFile(userId, file, options);

  options.onProgress?.({ progress: 10 });
  const meta = await api.saveFile(file.name, await file.arrayBuffer(), options.folderId ?? null);
  options.onProgress?.({ progress: 100 });
  return fromLocalMeta(meta);
};

const getCloudGpFiles = async (userId: string): Promise<UserGpFile[]> => {
  const q = query(
    collection(db, "users", userId, "gpFiles"),
    orderBy("uploadedAt", "desc")
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name,
      downloadUrl: data.downloadUrl,
      storagePath: data.storagePath,
      uploadedAt: data.uploadedAt?.toDate?.() ?? new Date(),
      size: data.size ?? 0,
      folderId: data.folderId ?? null,
      location: "cloud" as const,
    };
  });
};

const getLocalGpFiles = async (): Promise<UserGpFile[]> => {
  const api = getGpLibraryApi();
  if (!api) return [];
  try {
    return (await api.listFiles()).map(fromLocalMeta);
  } catch {
    return [];
  }
};

/** The folders linked in the desktop app, read again, and the tabs in them. */
const getTabFolderListing = async (): Promise<{ folders: LinkedTabFolder[]; files: UserGpFile[] }> => {
  const api = getTabFoldersApi();
  if (!api) return { folders: [], files: [] };
  try {
    const listing = await api.list();
    return { folders: listing.folders, files: listing.files.map(fromFolderFile) };
  } catch {
    return { folders: [], files: [] };
  }
};

export interface UserGpLibrary {
  /** Every file, newest first. */
  files: UserGpFile[];
  /** Folders of the player's own linked in the desktop app; their tabs are among `files`. */
  linkedFolders: LinkedTabFolder[];
}

/** The whole library: cloud files plus, in the desktop app, the ones on this computer. */
export const getUserGpLibrary = async (userId: string): Promise<UserGpLibrary> => {
  const [cloud, local, linked] = await Promise.all([
    getCloudGpFiles(userId),
    getLocalGpFiles(),
    getTabFolderListing(),
  ]);
  return {
    files: [...cloud, ...local, ...linked.files].sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()),
    linkedFolders: linked.folders,
  };
};

/** Cloud files plus, in the desktop app, the ones on this computer — newest first. */
export const getUserGpFiles = async (userId: string): Promise<UserGpFile[]> =>
  (await getUserGpLibrary(userId)).files;

export const moveUserGpFile = async (
  userId: string,
  file: UserGpFile,
  folderId: string | null
): Promise<void> => {
  // A linked folder is the player's own: it is arranged on their disk.
  if (file.location === "folder") throw new Error("Tabs in a linked folder are moved on disk");
  if (file.location === "local") {
    const api = getGpLibraryApi();
    if (!api) throw new Error("Local GP library unavailable");
    await api.moveFile(file.id, folderId);
    return;
  }
  await updateDoc(doc(db, "users", userId, "gpFiles", file.id), { folderId });
};

export const deleteUserGpFile = async (
  userId: string,
  file: UserGpFile
): Promise<void> => {
  if (file.location === "folder") throw new Error("Tabs in a linked folder are deleted on disk");
  if (file.location === "local") {
    const api = getGpLibraryApi();
    if (!api) throw new Error("Local GP library unavailable");
    await api.deleteFile(file.id);
    return;
  }
  await deleteDoc(doc(db, "users", userId, "gpFiles", file.id));
  try {
    await deleteObject(ref(storage, file.storagePath));
  } catch {
    // Storage file may already be gone
  }
};

/**
 * The url to load a library file by id (what a song's progress stores), or null
 * when it is gone — or is a desktop-only file and this isn't that desktop app.
 */
export const resolveUserGpFileUrl = async (
  userId: string,
  gpFileId: string
): Promise<string | null> => {
  if (isTabFolderFileId(gpFileId)) {
    const found = await getTabFoldersApi()?.findFile(gpFileId).catch(() => null);
    return found ? `${TAB_FOLDER_URL_PREFIX}${found.id}` : null;
  }
  if (isLocalGpFileId(gpFileId)) {
    const files = await getLocalGpFiles();
    return files.find((f) => f.id === gpFileId)?.downloadUrl ?? null;
  }

  const gpFileSnap = await getDoc(doc(db, "users", userId, "gpFiles", gpFileId));
  if (!gpFileSnap.exists()) return null;
  const { downloadUrl } = gpFileSnap.data() as { downloadUrl?: string };
  return downloadUrl ?? null;
};

const readLocalGpFile = async (id: string, fileName: string): Promise<File> => {
  const api = getGpLibraryApi();
  if (!api) throw new Error("This file is only available in the desktop app");
  const stored = await api.readFile(id);
  if (!stored) throw new Error("Local GP file not found");
  // A song package's tab is told from a Guitar Pro file by its name alone, and
  // callers often make one up from a title — so it keeps the one it was stored under.
  const name = isSongPackTab(stored.name) ? stored.name : fileName;
  // Copy into a fresh buffer: the IPC payload can be a view into a larger pooled one.
  return new File([new Uint8Array(stored.data)], name, { type: "application/octet-stream" });
};

// The name on disk, not the one the caller has: the tab may have been renamed
// (keeping its id), and the parser goes by the extension.
const readTabFolderFile = async (id: string): Promise<File> => {
  const api = getTabFoldersApi();
  if (!api) throw new Error("This file is only available in the desktop app");
  const stored = await api.readFile(id);
  if (!stored) throw new Error("Tab not found in its folder");
  return new File([new Uint8Array(stored.data)], stored.name, { type: "application/octet-stream" });
};

/** Fetch a stored GP file — off disk for local files, via a server-side proxy (CORS) for cloud ones. */
export const fetchGpFileAsFile = async (
  downloadUrl: string,
  fileName: string
): Promise<File> => {
  if (downloadUrl.startsWith(LOCAL_GP_URL_PREFIX)) {
    return readLocalGpFile(downloadUrl.slice(LOCAL_GP_URL_PREFIX.length), fileName);
  }
  if (downloadUrl.startsWith(TAB_FOLDER_URL_PREFIX)) {
    return readTabFolderFile(downloadUrl.slice(TAB_FOLDER_URL_PREFIX.length));
  }

  const user = auth.currentUser;
  if (!user) throw new Error("Not authenticated");
  const idToken = await getIdToken(user);

  const response = await fetch("/api/get-gp-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ downloadUrl, idToken }),
  });

  if (!response.ok) throw new Error("Failed to download GP file");
  const blob = await response.blob();
  return new File([blob], fileName, { type: "application/octet-stream" });
};
