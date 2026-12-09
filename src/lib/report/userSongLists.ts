import type { SongListInterface } from "lib/report/submitPracticeReport";
import { firestore } from "utils/firebase/api/firebase.config";

interface UserSongEntry {
  id: string;
  status: unknown;
}

/**
 * Sorts a player's songs into the three lists, keeping only songs the
 * catalogue still holds — the same lists `getUserSongs` builds in the browser,
 * so a song badge is graded on the server exactly as its progress bar shows.
 */
export const bucketUserSongs = (
  entries: UserSongEntry[],
  existingSongIds: Set<string>,
): SongListInterface => {
  const lists: SongListInterface = {
    wantToLearn: [],
    learning: [],
    learned: [],
  };
  for (const { id, status } of entries) {
    if (!existingSongIds.has(id)) continue;
    if (status === "wantToLearn") lists.wantToLearn.push(id);
    else if (status === "learning") lists.learning.push(id);
    else if (status === "learned") lists.learned.push(id);
  }
  return lists;
};

/**
 * The player's song lists for grading achievements while a report is filed.
 * Server-only, on the Admin SDK: the report route has no Firebase sign-in, and
 * the rules refuse a signed-out caller. Achievements only count the lists, so
 * they hold song ids rather than whole songs.
 */
export const getUserSongListsAdmin = async (
  uid: string,
): Promise<SongListInterface> => {
  const snapshot = await firestore
    .collection("users")
    .doc(uid)
    .collection("userSongs")
    .get();

  // The doc id is the song id — a doc written by a side path (backing track
  // sync, section maps) may not carry the field.
  const entries: UserSongEntry[] = snapshot.docs.map(
    (docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
      const data = docSnap.data();
      return {
        id: typeof data.songId === "string" ? data.songId : docSnap.id,
        status: data.status,
      };
    },
  );
  if (entries.length === 0) return bucketUserSongs([], new Set());

  const ids = Array.from(new Set(entries.map((entry) => entry.id)));
  const songs = await firestore.getAll(
    ...ids.map((id) => firestore.collection("songs").doc(id)),
    // Only whether each song exists matters, not what it says.
    { fieldMask: ["title"] },
  );
  const existing = new Set<string>(
    songs
      .filter((song: FirebaseFirestore.DocumentSnapshot) => song.exists)
      .map((song: FirebaseFirestore.DocumentSnapshot) => song.id),
  );

  return bucketUserSongs(entries, existing);
};
