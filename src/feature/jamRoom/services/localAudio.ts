/**
 * Audio files of the player's own backing tracks, kept in this device's
 * IndexedDB and nowhere else — nothing is uploaded. Offered only in the
 * desktop app (see isLocalAudioAvailable): a browser may clear its storage
 * whenever it likes, the app's profile stays put.
 */

const DB_NAME = "rq-jam-room";
const STORE = "audio";

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const run = async <T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<T> => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
};

/** The desktop app, with IndexedDB to keep the file in. */
export const isLocalAudioAvailable = (): boolean =>
  typeof window !== "undefined" && !!window.electronWindow && typeof indexedDB !== "undefined";

export const saveLocalAudio = (trackId: string, file: Blob) =>
  run<IDBValidKey>("readwrite", (store) => store.put(file, trackId));

export const loadLocalAudio = async (trackId: string): Promise<Blob | null> =>
  (await run<Blob | undefined>("readonly", (store) => store.get(trackId))) ?? null;

export const deleteLocalAudio = (trackId: string) =>
  run<undefined>("readwrite", (store) => store.delete(trackId));
