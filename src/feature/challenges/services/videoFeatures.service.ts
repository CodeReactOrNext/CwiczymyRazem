import type { VideoFeatures } from "feature/tabSync/services/videoListening";
import { evenHits } from "feature/tabSync/utils/heardVideo";

/**
 * The waveform outline and the hits of challenge videos the owner listened to,
 * in this device's IndexedDB, so one listen is enough. Measurements only — the
 * sound itself is never stored.
 */

const DB_NAME = "rq-challenge-videos";
const STORE = "features";

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> => {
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

export const saveVideoFeatures = (youtubeId: string, features: VideoFeatures) =>
  run<IDBValidKey>("readwrite", (store) => store.put(features, youtubeId));

/** Null when nobody listened to it here, or the storage can't be read. */
export const loadVideoFeatures = (youtubeId: string): Promise<VideoFeatures | null> =>
  run<VideoFeatures | undefined>("readonly", (store) => store.get(youtubeId))
    // Evened here too, for a video listened to before that was done while listening.
    .then((features) => (features ? { ...features, onsets: evenHits(features.onsets) } : null))
    .catch(() => null);
