import type { ImprovVoter } from "feature/improv/types/improv.types";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * Who voted for each pool track, by name and face: track id → voters, in the
 * order they voted.
 *
 * A vote stores only the player's id. The first read that meets an id without a
 * profile looks it up and keeps it on the track (`voterProfiles`) — every open
 * improv page asks for the pool once a minute, and the voters must not cost a
 * read each time.
 */
export const readTrackVoters = async (
  docs: DocumentSnapshot[],
): Promise<Map<string, ImprovVoter[]>> => {
  const pool = docs.map((doc) => {
    const data = doc.data() ?? {};
    const voters: string[] = data.voters ?? [];
    const known: Record<string, Omit<ImprovVoter, "id">> =
      data.voterProfiles ?? {};
    return {
      doc,
      voters,
      known,
      missing: voters.filter((id) => !known[id]),
    };
  });

  const found = new Map<string, Omit<ImprovVoter, "id">>();
  const missing = [...new Set(pool.flatMap((track) => track.missing))];
  if (missing.length > 0) {
    const users: DocumentSnapshot[] = await firestore.getAll(
      ...missing.map((id) => firestore.collection("users").doc(id)),
    );
    for (const user of users) {
      const data = user.data();
      found.set(user.id, {
        name: data?.displayName || "Anonymous",
        avatar: data?.avatar || "",
      });
    }
    await Promise.all(
      pool
        .filter((track) => track.missing.length > 0)
        .map((track) =>
          track.doc.ref
            .update(
              Object.fromEntries(
                track.missing.map((id) => [
                  `voterProfiles.${id}`,
                  found.get(id),
                ]),
              ),
            )
            // Only a cache: the next read simply looks them up again.
            .catch((error: unknown) =>
              console.error("improv voter profiles not saved", error),
            ),
        ),
    );
  }

  return new Map(
    pool.map(({ doc, voters, known }) => [
      doc.id,
      voters.flatMap((id) => {
        const profile = known[id] ?? found.get(id);
        return profile ? [{ id, name: profile.name, avatar: profile.avatar }] : [];
      }),
    ]),
  );
};
