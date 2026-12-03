import { authenticateDuelRequest, sendDuelError } from "lib/duels/duelApi";
import { withdrawDuelInvite } from "lib/duels/duelServer";
import type { NextApiRequest, NextApiResponse } from "next";

/** The sender takes a challenge back, or the player it names declines it. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const userId = await authenticateDuelRequest(req, res);
  if (!userId) return;

  const { inviteId } = req.body as { inviteId?: string };
  if (typeof inviteId !== "string" || !inviteId) {
    return res.status(400).json({ error: "Missing challenge" });
  }

  try {
    const withdrawn = await withdrawDuelInvite(userId, inviteId);
    return res.status(200).json({ withdrawn });
  } catch (error) {
    return sendDuelError(res, error, "invites/withdraw");
  }
}
