import type { DailyExerciseEntry, DailyRun, DailyRunDetail } from "feature/dailyExercise/types/dailyExercise.types";
import { boardExerciseId, isDailyBoardOpen } from "feature/dailyExercise/utils/dailyExercise";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { firestore } from "utils/firebase/api/firebase.config";

const boardRef = (dayKey: string) =>
  firestore.collection("dailyExerciseLeaderboards").doc(dayKey) as DocumentReference;

/**
 * The exercise `dayKey`'s board is for. While the board is open, the first
 * call writes the day's draw onto it, and every later call returns what was
 * written, even after a deploy has moved the draw (see boardExerciseId). A day
 * that has not started or has long closed is only read, never written.
 */
export async function pinDailyExercise(dayKey: string, now: Date = new Date()): Promise<string | null> {
  const ref = boardRef(dayKey);
  const written = (await ref.get()).data()?.exerciseId;
  if (typeof written === "string") return written;
  if (!isDailyBoardOpen(dayKey, now)) return null;

  return firestore.runTransaction(async (tx: Transaction) => {
    const board = (await tx.get(ref)).data();
    const exerciseId = boardExerciseId(board, dayKey);
    if (exerciseId && board?.exerciseId !== exerciseId) {
      tx.set(ref, { exerciseId }, { merge: true });
    }
    return exerciseId;
  });
}

const runRef = (dayKey: string, userId: string) =>
  boardRef(dayKey).collection("runs").doc(userId) as DocumentReference;

/** How a player's best run of `dayKey` was played, if it was kept. */
export async function readDailyRun(dayKey: string, userId: string): Promise<DailyRunDetail | null> {
  return ((await runRef(dayKey, userId).get()).data() as DailyRunDetail | undefined) ?? null;
}

export type DailyRunRejection = "BOARD_CLOSED" | "NOT_DAILY";

export class DailyRunRejected extends Error {
  constructor(readonly reason: DailyRunRejection) {
    super(reason);
  }
}

/**
 * Banks `entry` on `dayKey`'s board if it is a run of the board's exercise and
 * the player's best there. Returns whether it was a new best. The caller checks
 * that the board is still open; this guards what only the transaction can:
 * the board is not settled yet, and it is for this exercise. `run` is how it
 * was played, kept beside the entry for whoever opens it.
 */
export async function bankDailyRun(
  dayKey: string,
  exerciseId: string,
  entry: DailyExerciseEntry,
  run: DailyRun | null = null,
): Promise<boolean> {
  const ref = boardRef(dayKey);
  const entryRef = ref.collection("entries").doc(entry.userId) as DocumentReference;

  return firestore.runTransaction(async (tx: Transaction) => {
    const board = (await tx.get(ref)).data();
    const existing = await tx.get(entryRef);

    // Settled means its #1 is already paid — a late run must not reshuffle it.
    if (board?.settled) throw new DailyRunRejected("BOARD_CLOSED");
    // One board, one exercise: a run of anything else would be ranked against
    // runs it has nothing in common with.
    if (boardExerciseId(board, dayKey) !== exerciseId) throw new DailyRunRejected("NOT_DAILY");

    if (board?.exerciseId !== exerciseId) tx.set(ref, { exerciseId }, { merge: true });
    if (existing.exists && (existing.data()?.score ?? 0) >= entry.score) return false;
    tx.set(entryRef, run ? { ...entry, hasRun: true } : entry);
    if (run) {
      const { score, accuracy, bpm, updatedAt } = entry;
      const detail: DailyRunDetail = { ...run, score, accuracy, ...(bpm !== undefined && { bpm }), updatedAt };
      tx.set(runRef(dayKey, entry.userId), detail);
    }
    return true;
  });
}
