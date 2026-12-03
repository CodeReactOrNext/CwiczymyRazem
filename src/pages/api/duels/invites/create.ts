import { authenticateDuelRequest, sendDuelError } from "lib/duels/duelApi";
import { createDuelInvite, readDuelIdentity } from "lib/duels/duelServer";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Sends a friendly duel challenge: to one player by id (from their profile),
 * or — with no `toUserId` — as a link anyone can accept.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const userId = await authenticateDuelRequest(req, res);
  if (!userId) return;

  const { toUserId, categories, league } = req.body as {
    toUserId?: unknown;
    categories?: unknown;
    league?: unknown;
  };
  if (
    toUserId !== undefined &&
    toUserId !== null &&
    typeof toUserId !== "string"
  ) {
    return res.status(400).json({ error: "Bad player" });
  }

  try {
    const result = await createDuelInvite(await readDuelIdentity(userId), {
      toUserId: toUserId || null,
      categories,
      league,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendDuelError(res, error, "invites/create");
  }
}
