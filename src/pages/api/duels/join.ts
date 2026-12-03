import { authenticateDuelRequest, sendDuelError } from "lib/duels/duelApi";
import { joinDuelQueue, readDuelIdentity } from "lib/duels/duelServer";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Enters the duel queue: paired straight away with whoever has waited longest
 * in the same league among the players whose picked groups overlap, or left
 * waiting as a ticket for the next player who joins.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const userId = await authenticateDuelRequest(req, res);
  if (!userId) return;

  // The league and groups the player will duel in; the server cleans them up
  // (and falls back to the pick saved last time when nothing is sent).
  const { categories, league } = req.body as {
    categories?: unknown;
    league?: unknown;
  };

  try {
    const result = await joinDuelQueue(await readDuelIdentity(userId), {
      categories,
      league,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendDuelError(res, error, "join");
  }
}
