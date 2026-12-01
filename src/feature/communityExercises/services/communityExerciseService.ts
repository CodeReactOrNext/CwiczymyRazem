import axios from "axios";
import type { CommunityExercise, CommunityExerciseRating,CreateCommunityExerciseInput } from "feature/communityExercises/types";
import { logger } from "feature/logger/Logger";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "utils/firebase/client/firebase.utils";

const COLLECTION = "communityExercises";
const RATINGS_SUBCOLLECTION = "ratings";
const THANKS_SUBCOLLECTION = "thanks";

export const createCommunityExercise = async (
  input: CreateCommunityExerciseInput,
  authorId: string,
  authorUsername: string
): Promise<string | null> => {
  try {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...input,
      authorId,
      authorUsername,
      averageRating: 0,
      ratingCount: 0,
      playCount: 0,
      thanksCount: 0,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    logger.error(error, { context: "createCommunityExercise" });
    return null;
  }
};

export const getCommunityExercises = async (): Promise<CommunityExercise[]> => {
  try {
    const q = query(
      collection(db, COLLECTION),
      where("isPublic", "==", true),
      orderBy("averageRating", "desc")
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as CommunityExercise));
  } catch (error) {
    logger.error(error, { context: "getCommunityExercises" });
    return [];
  }
};

export const getCommunityExerciseById = async (exerciseId: string): Promise<CommunityExercise | null> => {
  try {
    const snap = await getDoc(doc(db, COLLECTION, exerciseId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as CommunityExercise;
  } catch (error) {
    logger.error(error, { context: "getCommunityExerciseById" });
    return null;
  }
};

export const updateCommunityExercise = async (
  exerciseId: string,
  input: CreateCommunityExerciseInput
): Promise<boolean> => {
  try {
    await updateDoc(doc(db, COLLECTION, exerciseId), {
      ...input,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error(error, { context: "updateCommunityExercise" });
    return false;
  }
};

/** Flips an exercise between the Community library and the author's private shelf. */
export const setCommunityExerciseVisibility = async (
  exerciseId: string,
  isPublic: boolean
): Promise<boolean> => {
  try {
    await updateDoc(doc(db, COLLECTION, exerciseId), {
      isPublic,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error(error, { context: "setCommunityExerciseVisibility" });
    return false;
  }
};

export const getUserCommunityExercises = async (userId: string): Promise<CommunityExercise[]> => {
  try {
    const q = query(
      collection(db, COLLECTION),
      where("authorId", "==", userId),
      orderBy("createdAt", "desc")
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as CommunityExercise));
  } catch (error) {
    logger.error(error, { context: "getUserCommunityExercises" });
    return [];
  }
};

export const deleteCommunityExercise = async (exerciseId: string): Promise<boolean> => {
  try {
    await deleteDoc(doc(db, COLLECTION, exerciseId));
    return true;
  } catch (error) {
    logger.error(error, { context: "deleteCommunityExercise" });
    return false;
  }
};

export const getUserRatingForExercise = async (
  exerciseId: string,
  userId: string
): Promise<number | null> => {
  try {
    const ref = doc(db, COLLECTION, exerciseId, RATINGS_SUBCOLLECTION, userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return (snap.data() as CommunityExerciseRating).rating;
  } catch (error) {
    logger.error(error, { context: "getUserRatingForExercise" });
    return null;
  }
};

export const rateExercise = async (
  exerciseId: string,
  userId: string,
  newRating: number
): Promise<boolean> => {
  try {
    const exerciseRef = doc(db, COLLECTION, exerciseId);
    const ratingRef = doc(db, COLLECTION, exerciseId, RATINGS_SUBCOLLECTION, userId);

    await runTransaction(db, async (tx) => {
      const exerciseSnap = await tx.get(exerciseRef);
      const ratingSnap = await tx.get(ratingRef);

      if (!exerciseSnap.exists()) throw new Error("Exercise not found");

      const exercise = exerciseSnap.data() as Omit<CommunityExercise, "id">;
      const prevRating = ratingSnap.exists() ? (ratingSnap.data() as CommunityExerciseRating).rating : null;

      let newCount = exercise.ratingCount;
      let newSum = exercise.averageRating * exercise.ratingCount;

      if (prevRating !== null) {
        newSum = newSum - prevRating + newRating;
      } else {
        newSum = newSum + newRating;
        newCount = newCount + 1;
      }

      const newAverage = newCount > 0 ? newSum / newCount : 0;

      tx.set(ratingRef, { rating: newRating, createdAt: serverTimestamp() });
      tx.update(exerciseRef, { averageRating: newAverage, ratingCount: newCount });
    });

    return true;
  } catch (error) {
    logger.error(error, { context: "rateExercise" });
    return false;
  }
};

/**
 * Increments the "played" counter on a community exercise when a session opens
 * it — from the Community tab, a plan, a goal or the calendar alike, so only
 * the doc id is known here and the author is looked up. No-ops (and doesn't
 * count) when the author starts their own exercise, so the number reflects
 * real usage by other people rather than the author testing it.
 */
export const recordCommunityExercisePlay = async (
  exerciseId: string,
  userId: string | null
): Promise<boolean> => {
  if (!userId) return false;
  try {
    const ref = doc(db, COLLECTION, exerciseId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().authorId === userId) return false;
    await updateDoc(ref, { playCount: increment(1) });
    return true;
  } catch (error) {
    logger.error(error, { context: "recordCommunityExercisePlay" });
    return false;
  }
};

export const getUserThanksForExercise = async (
  exerciseId: string,
  userId: string
): Promise<boolean> => {
  try {
    const ref = doc(db, COLLECTION, exerciseId, THANKS_SUBCOLLECTION, userId);
    const snap = await getDoc(ref);
    return snap.exists();
  } catch (error) {
    logger.error(error, { context: "getUserThanksForExercise" });
    return false;
  }
};

async function getIdToken(): Promise<string> {
  const token = await auth.currentUser!.getIdToken();
  return token;
}

/**
 * Thanks the exercise's author, awarding them fame. Writes go through a
 * backend endpoint (Admin SDK) rather than the client SDK, since this
 * mutates another user's document — see firestore.rules for the
 * `communityExercises/{id}/thanks` subcollection (client read-only).
 */
export const thankExercise = async (
  exerciseId: string
): Promise<{ ok: boolean; alreadyThanked?: boolean; error?: string }> => {
  try {
    const idToken = await getIdToken();
    await axios.post("/api/community-exercises/thank", { idToken, exerciseId });
    return { ok: true };
  } catch (error: any) {
    const status = error?.response?.status;
    if (status === 409) return { ok: false, alreadyThanked: true };
    logger.error(error, { context: "thankExercise" });
    return { ok: false, error: error?.response?.data?.error };
  }
};

/**
 * A community exercise as a step of a public roadmap points at it — readable
 * even when it is private to its author, since the server checks the step
 * (see /api/community-exercises/roadmap-step). Null when it may not be opened.
 */
export const getRoadmapStepExercise = async (
  roadmapId: string,
  exerciseId: string
): Promise<CommunityExercise | null> => {
  try {
    if (!auth.currentUser) return null;
    const idToken = await getIdToken();
    const { data } = await axios.post<{ exercise: CommunityExercise }>(
      "/api/community-exercises/roadmap-step",
      { idToken, roadmapId, exerciseId }
    );
    return data.exercise ?? null;
  } catch (error) {
    logger.error(error, { context: "getRoadmapStepExercise" });
    return null;
  }
};

/**
 * Records that the current user completed a community exercise, awarding
 * the author a small fame reward the first time (deduplicated server-side).
 * Fire-and-forget from the caller's perspective — failures are logged, not
 * surfaced, since this shouldn't block the practice-finish flow.
 */
export const recordExerciseCompletion = async (exerciseId: string): Promise<void> => {
  try {
    const idToken = await getIdToken();
    await axios.post("/api/community-exercises/complete", { idToken, exerciseId });
  } catch (error) {
    logger.error(error, { context: "recordExerciseCompletion" });
  }
};
