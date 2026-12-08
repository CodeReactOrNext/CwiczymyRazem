import type { ChallengePlayAlongRun } from "feature/challenges/types/challenge.types";
import { isChallengeLive } from "feature/challenges/utils/challengeMonth";
import { isPlayAlongReady, judgePlayAlongRun, mergePlayAlongRun } from "feature/challenges/utils/playAlong";
import type * as admin from "firebase-admin";
import { playAlongRunRef, readChallenge, readRunner } from "lib/challenges/playAlongServer";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * Keeps one play-along run on the live board. The score is worked out in the
 * player's browser like every score in the app; what the server holds it to is
 * the rest: the board is this month's, the song has a play-along, the tab was
 * the linked file, the run lasted a whole pass at the video's tempo.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { idToken, challengeId, songId, accuracy, runMs, fingerprint, bpm } = req.body ?? {};
  if (typeof idToken !== "string" || !idToken) return res.status(401).json({ error: "Unauthorized" });
  if (typeof challengeId !== "string" || typeof songId !== "string" || typeof fingerprint !== "string") {
    return res.status(400).json({ error: "Bad request" });
  }

  let userId: string;
  try {
    userId = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // Archived boards keep no play-along ranking — the owner's call (2026-12-07).
  if (!isChallengeLive(challengeId)) return res.status(409).json({ error: "closed" });

  try {
    const challenge = await readChallenge(challengeId);
    const playAlong = challenge?.songs.find((song) => song.songId === songId)?.playAlong;
    if (!isPlayAlongReady(playAlong)) return res.status(404).json({ error: "no_play_along" });

    const rejection = judgePlayAlongRun(
      { accuracy: Number(accuracy), runMs: Number(runMs), fingerprint, bpm: Number(bpm) },
      playAlong,
    );
    if (rejection) return res.status(422).json({ error: rejection });

    const runner = await readRunner(userId);
    const ref = playAlongRunRef(challengeId, userId, songId);
    const standing = await firestore.runTransaction(async (tx: admin.firestore.Transaction) => {
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data() as ChallengePlayAlongRun) : null;
      const next = mergePlayAlongRun(existing, { challengeId, songId, userId, ...runner }, Number(accuracy), Date.now());
      tx.set(ref, next);
      return { next, previousBest: existing?.bestAccuracy ?? null };
    });

    return res.status(200).json({
      run: standing.next,
      isNewBest: standing.previousBest === null || standing.next.bestAccuracy > standing.previousBest,
    });
  } catch (error) {
    console.error("play-along-run", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
