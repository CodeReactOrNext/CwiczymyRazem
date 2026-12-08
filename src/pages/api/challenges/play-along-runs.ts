import { isChallengeLive } from "feature/challenges/utils/challengeMonth";
import { readPlayAlongRuns } from "lib/challenges/playAlongServer";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * The live board's play-along standings, best first — what the ranking on
 * /challenges shows. Public like the board itself; archived boards have none.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const challengeId = typeof req.query.challengeId === "string" ? req.query.challengeId : "";
  if (!/^\d{4}-\d{2}$/.test(challengeId)) return res.status(400).json({ error: "Bad request" });
  if (!isChallengeLive(challengeId)) return res.status(200).json({ runs: [] });

  try {
    const runs = await readPlayAlongRuns(challengeId);
    // A board's standings move with every run; a short shared cache keeps a
    // busy evening from reading the whole collection per visitor.
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({ runs });
  } catch (error) {
    console.error("play-along-runs", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
