import type {
  Challenge,
  ChallengePlayAlong,
  ChallengePlayAlongRun,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import {
  PLAY_ALONG_RUNS_COLLECTION,
  playAlongRunDocId,
} from "feature/challenges/types/challenge.types";
import { rankPlayAlongRuns, validatePlayAlong } from "feature/challenges/utils/playAlong";
import { canEditPlayAlong } from "feature/challenges/utils/playAlongEditors";
import { cleanTempoAnchors } from "feature/challenges/utils/playAlongSync";
import type * as admin from "firebase-admin";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * Admin SDK access to play-along results. Players never write them: a run is
 * judged and kept by /api/challenges/play-along-run, and the board reads them
 * back through /api/challenges/play-along-runs — so the collection needs no
 * client rules at all.
 */

export const readChallenge = async (challengeId: string): Promise<Challenge | null> => {
  const snap = await firestore.collection("challenges").doc(challengeId).get();
  return snap.exists ? ({ id: snap.id, ...snap.data() } as Challenge) : null;
};

/** Every play-along standing on a board, best first. */
export const readPlayAlongRuns = async (challengeId: string): Promise<ChallengePlayAlongRun[]> => {
  const snap = await firestore
    .collection(PLAY_ALONG_RUNS_COLLECTION)
    .where("challengeId", "==", challengeId)
    .get();
  return rankPlayAlongRuns(snap.docs.map((doc: admin.firestore.QueryDocumentSnapshot) => doc.data() as ChallengePlayAlongRun));
};

export const playAlongRunRef = (
  challengeId: string,
  userId: string,
  songId: string,
): admin.firestore.DocumentReference =>
  firestore.collection(PLAY_ALONG_RUNS_COLLECTION).doc(playAlongRunDocId(challengeId, userId, songId));

/** The name and avatar a run is shown under, as the player's profile has them now. */
export const readRunner = async (userId: string): Promise<{ userName: string; userAvatarUrl: string | null }> => {
  const snap = await firestore.collection("users").doc(userId).get();
  const data = snap.data() ?? {};
  return {
    userName: typeof data.displayName === "string" && data.displayName ? data.displayName : "Anonymous",
    userAvatarUrl: typeof data.avatar === "string" && data.avatar ? data.avatar : null,
  };
};

/**
 * Whether the account may edit play-alongs: one on the owner's list, or one
 * with the admin role — which only the backend writes.
 */
export const mayEditPlayAlong = async (userId: string): Promise<boolean> => {
  if (canEditPlayAlong(userId)) return true;
  const snap = await firestore.collection("users").doc(userId).get();
  return canEditPlayAlong(userId, snap.data()?.role);
};

const PLAY_ALONG_FIELDS: (keyof ChallengePlayAlong)[] = [
  "youtubeId", "tabUrl", "trackIndex", "trackName", "fingerprint", "barCount", "offsetMs", "bpm", "durationSec",
  "tempoAnchors",
];

/** What a posted play-along is stored as, or what is wrong with it. */
export const preparePlayAlong = (
  posted: unknown,
  { draft }: { draft: boolean },
): { playAlong: ChallengePlayAlong } | { error: string } => {
  const source = (posted ?? {}) as Partial<Record<keyof ChallengePlayAlong, unknown>>;
  // Firestore takes no undefined, so a field left out stays out.
  const picked = Object.fromEntries(
    PLAY_ALONG_FIELDS.map((field) => [field, source[field]]).filter(([, value]) => value !== undefined),
  ) as Partial<ChallengePlayAlong>;
  if (picked.tempoAnchors !== undefined) {
    const anchors = cleanTempoAnchors(picked.tempoAnchors);
    if (anchors?.length) picked.tempoAnchors = anchors;
    else if (anchors) delete picked.tempoAnchors;
  }
  const problem = validatePlayAlong(picked);
  if (problem) return { error: problem };
  const playAlong: ChallengePlayAlong = {
    ...(picked as ChallengePlayAlong),
    tabUrl: picked.tabUrl!.trim(),
    updatedAt: Date.now(),
  };
  if (draft) playAlong.draft = true;
  return { playAlong };
};

/**
 * Rewrites one song's play-along on a board — `update` gets the stored one
 * and returns the next, or null to unlink it. The board keeps its songs as
 * one array, so the song is rewritten in place. Throws "not_found" for a song
 * that isn't on the board.
 */
export const updateSongPlayAlong = async (
  challengeId: string,
  songId: string,
  update: (current: ChallengePlayAlong | undefined) => ChallengePlayAlong | null,
): Promise<ChallengeSong[]> => {
  const ref: admin.firestore.DocumentReference = firestore.collection("challenges").doc(challengeId);
  return firestore.runTransaction(async (tx: admin.firestore.Transaction) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("not_found");
    const current = (snap.data()?.songs ?? []) as ChallengeSong[];
    const song = current.find((entry) => entry.songId === songId);
    if (!song) throw new Error("not_found");
    const next = update(song.playAlong);
    const updated = current.map((entry) => {
      if (entry.songId !== songId) return entry;
      const { playAlong: _previous, ...rest } = entry;
      return next ? { ...rest, playAlong: next } : rest;
    });
    tx.update(ref, { songs: updated });
    return updated;
  });
};
