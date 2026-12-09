import {
  isSongTuningId,
  moveTuningVote,
  resolveSharedTuning,
  type SongTuningVoteResponse,
} from "feature/songs/utils/songTuning";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * A player says what the song is played in. One vote per player and song: a
 * new vote moves theirs. The song's shared tuning is recomputed from the
 * votes (resolveSharedTuning), and the voted tuning becomes the player's own.
 * Song fields are server-only in firestore.rules, so this runs on Admin SDK.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SongTuningVoteResponse | { error: string }>
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, songId, tuningId } = req.body ?? {};
  if (typeof idToken !== "string" || !idToken) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (typeof songId !== "string" || !songId || songId.includes("/")) {
    return res.status(400).json({ error: "Missing songId" });
  }
  if (!isSongTuningId(tuningId)) {
    return res.status(400).json({ error: "Invalid tuning" });
  }

  let userId: string;
  try {
    userId = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // The admin config's loose typing would read these as queries in tx.get.
  const songRef = firestore.collection("songs").doc(songId) as DocumentReference;
  const voteRef = songRef.collection("tuningVotes").doc(userId) as DocumentReference;
  const progressRef = firestore
    .collection("users")
    .doc(userId)
    .collection("songProgress")
    .doc(songId) as DocumentReference;

  try {
    const result = await firestore.runTransaction(async (tx: Transaction) => {
      const songSnap = await tx.get(songRef);
      const voteSnap = await tx.get(voteRef);
      if (!songSnap.exists) return null;

      const song = songSnap.data() ?? {};
      const previous = voteSnap.exists ? (voteSnap.data()?.tuningId as string | undefined) : undefined;
      const tuningVotes = moveTuningVote(song.tuningVotes, previous, tuningId);
      const tuning = resolveSharedTuning(song.tuning, tuningVotes);

      // update() replaces the whole map, so votes that dropped to zero go.
      tx.update(songRef, {
        tuningVotes,
        tuning: tuning ?? FieldValue.delete(),
      });
      tx.set(voteRef, { tuningId, updatedAt: FieldValue.serverTimestamp() });
      tx.set(
        progressRef,
        { songId, tuningId, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      return { tuning, tuningVotes };
    });

    if (!result) return res.status(404).json({ error: "Song not found" });
    return res.status(200).json(result);
  } catch (error) {
    console.error("Song tuning vote failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
