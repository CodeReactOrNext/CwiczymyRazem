import type { ChallengePlayAlong } from "feature/challenges/types/challenge.types";
import { currentChallengeId } from "feature/challenges/utils/challengeMonth";
import {
  preparePlayAlong,
  readChallenge,
  readPlayAlongRuns,
  updateSongPlayAlong,
} from "lib/challenges/playAlongServer";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * The admin's side of challenge play-alongs: read a board with every result on
 * it, and link or unlink a song's YouTube backing and Ultimate Guitar tab.
 * Behind ADMIN_PASSWORD like the rest of /api/admin.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const password = req.headers["x-admin-password"] || req.body?.password;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || password !== adminPassword) return res.status(401).json({ error: "Unauthorized" });

  if (req.method === "GET") {
    const challengeId =
      typeof req.query.challengeId === "string" && /^\d{4}-\d{2}$/.test(req.query.challengeId)
        ? req.query.challengeId
        : currentChallengeId();
    try {
      const [challenge, runs] = await Promise.all([readChallenge(challengeId), readPlayAlongRuns(challengeId)]);
      return res.status(200).json({
        challengeId,
        challenge: challenge ? { id: challenge.id, title: challenge.title, songs: challenge.songs } : null,
        runs,
      });
    } catch (error) {
      console.error("admin/challenges GET", error);
      return res.status(500).json({ error: "Internal error" });
    }
  }

  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { action, challengeId, songId, playAlong } = req.body ?? {};
  if (typeof challengeId !== "string" || typeof songId !== "string") {
    return res.status(400).json({ error: "challengeId and songId are required" });
  }
  if (action !== "save" && action !== "clear") return res.status(400).json({ error: "Unknown action" });

  let next: ChallengePlayAlong | null = null;
  if (action === "save") {
    const prepared = preparePlayAlong(playAlong, { draft: playAlong?.draft === true });
    if ("error" in prepared) return res.status(400).json({ error: prepared.error });
    next = prepared.playAlong;
  }

  try {
    const songs = await updateSongPlayAlong(challengeId, songId, () => next);
    return res.status(200).json({ songs });
  } catch (error) {
    if (error instanceof Error && error.message === "not_found") {
      return res.status(404).json({ error: "Song is not on that board" });
    }
    console.error("admin/challenges POST", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
