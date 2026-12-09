import { doc, getDoc } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

/**
 * The name a Discord post shows for a player. A log already carries the name
 * it was written with — use it: the server (report route, song ratings) has no
 * Firebase sign-in, so the read below is refused there and the post would show
 * a bare uid. The read is only the fallback for a log without one.
 */
export const getUserDisplayName = async (
  userId: string,
  knownName?: string | null,
): Promise<string> => {
  if (knownName) return knownName;
  try {
    const userDoc = await getDoc(doc(db, "users", userId));
    if (userDoc.exists()) {
      return userDoc.data()?.displayName || userId;
    }
    return userId;
  } catch {
    return userId;
  }
};
