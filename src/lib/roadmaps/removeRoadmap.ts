import type { DocumentReference, Firestore } from "firebase-admin/firestore";

const ROADMAPS_COLLECTION = "roadmaps";
const PROGRESS_COLLECTION = "userRoadmapProgress";
/** Firestore allows 500 writes per batch; leave some room. */
const BATCH_SIZE = 450;

export type RemoveRoadmapResult = "ok" | "not_found" | "forbidden";

const deleteAll = async (db: Firestore, refs: DocumentReference[]) => {
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = db.batch();
    refs.slice(i, i + BATCH_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
};

/**
 * Deletes a roadmap the player generated, and with it every run through it —
 * the owner's progress and that of each player who started it — since a run
 * has nothing left to point at. Only the owner may.
 */
export async function deleteOwnRoadmap(
  db: Firestore,
  uid: string,
  roadmapId: string,
): Promise<RemoveRoadmapResult> {
  const ref = db.collection(ROADMAPS_COLLECTION).doc(roadmapId);
  const snap = await ref.get();
  if (!snap.exists) return "not_found";
  if (snap.data()?.userId !== uid) return "forbidden";
  const runs = await db
    .collection(PROGRESS_COLLECTION)
    .where("roadmapId", "==", roadmapId)
    .get();
  await deleteAll(db, [ref, ...runs.docs.map((doc) => doc.ref)]);
  return "ok";
}

/**
 * Takes a roadmap off the player's list: their progress on it goes, so it is
 * no longer "theirs" — a curated roadmap or another player's starts from
 * scratch the next time. The roadmap itself stays.
 */
export async function leaveRoadmap(
  db: Firestore,
  uid: string,
  roadmapId: string,
): Promise<RemoveRoadmapResult> {
  await db.collection(PROGRESS_COLLECTION).doc(`${uid}_${roadmapId}`).delete();
  return "ok";
}
