import type { DailyExerciseEntry, DailyExerciseSubmission } from "feature/dailyExercise/types/dailyExercise.types";
import { isDailyBoardOpen, isDailyDayKey } from "feature/dailyExercise/utils/dailyExercise";
import { parseDailyRun } from "feature/dailyExercise/utils/dailyRun";
import { bankDailyRun, DailyRunRejected } from "lib/dailyExercise/dailyBoard";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * Banks a mic-scored run of the exercise of the day. Only the exercise the
 * day's board is for counts (or yesterday's, for a session that ran over
 * midnight UTC — within the hour after it), and only a player's best run stays
 * on the board. Once a board closes and its #1 is paid, it takes no more runs.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, dayKey, exerciseId, score, accuracy, bpm, run } = req.body as DailyExerciseSubmission & {
    idToken?: string;
  };

  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (typeof exerciseId !== "string" || !isDailyDayKey(dayKey)) {
    return res.status(400).json({ error: "Missing exercise" });
  }
  if (!Number.isFinite(score) || score <= 0 || !Number.isFinite(accuracy)) {
    return res.status(400).json({ error: "Invalid score" });
  }
  if (!isDailyBoardOpen(dayKey)) {
    return res.status(409).json({ error: "That day's board is closed" });
  }

  let userId: string;
  try {
    userId = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const userDoc = await firestore.collection("users").doc(userId).get();
    const user = userDoc.data() ?? {};

    const entry: DailyExerciseEntry = {
      userId,
      displayName: user.displayName || "Anonymous",
      avatar: user.avatar || "",
      lvl: user.statistics?.lvl ?? 1,
      score: Math.round(score),
      accuracy: Math.max(0, Math.min(100, Math.round(accuracy))),
      ...(Number.isFinite(bpm) ? { bpm: Math.round(bpm!) } : {}),
      updatedAt: Date.now(),
    };
    const isNewBest = await bankDailyRun(dayKey, exerciseId, entry, parseDailyRun(run));

    return res.status(200).json({ isNewBest });
  } catch (error) {
    if (error instanceof DailyRunRejected) {
      return error.reason === "BOARD_CLOSED"
        ? res.status(409).json({ error: "That day's board is closed" })
        : res.status(400).json({ error: "Not the exercise of the day" });
    }
    console.error("daily-exercise/submit failed", error);
    return res.status(500).json({ error: "Could not save the score" });
  }
}
