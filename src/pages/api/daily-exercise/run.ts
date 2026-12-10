import { isDailyDayKey } from "feature/dailyExercise/utils/dailyExercise";
import { readDailyRun } from "lib/dailyExercise/dailyBoard";
import type { NextApiRequest, NextApiResponse } from "next";

const isUid = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,128}$/.test(value);

/**
 * How one player's best run on one day's board was played, note by note. As
 * public as the score it stands behind. Asked for only when someone opens the
 * run, and cached at the edge: the caller's `v` is the time the run was set, so
 * a better run has its own address and a cached one is never out of date.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { day, uid } = req.query;
  if (!isDailyDayKey(day) || !isUid(uid)) {
    return res.status(400).json({ error: "Missing run" });
  }

  try {
    const run = await readDailyRun(day, uid);
    if (!run) return res.status(404).json({ error: "No such run" });

    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
    return res.status(200).json(run);
  } catch (error) {
    console.error("daily-exercise/run failed", error);
    return res.status(500).json({ error: "Could not load the run" });
  }
}
