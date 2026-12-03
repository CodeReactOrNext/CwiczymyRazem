import { authenticateDuelRequest, sendDuelError } from "lib/duels/duelApi";
import { acceptDuelInvite, readDuelIdentity } from "lib/duels/duelServer";
import type { NextApiRequest, NextApiResponse } from "next";

/** Accepts a challenge — the friendly duel starts at once. */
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
    const result = await acceptDuelInvite(
      await readDuelIdentity(userId),
      inviteId,
    );
    return res.status(200).json(result);
  } catch (error) {
    return sendDuelError(res, error, "invites/accept");
  }
}
