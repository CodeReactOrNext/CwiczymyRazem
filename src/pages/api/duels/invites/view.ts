import { authenticateDuelRequest, sendDuelError } from "lib/duels/duelApi";
import { getDuelInviteForViewer } from "lib/duels/duelServer";
import type { NextApiRequest, NextApiResponse } from "next";

/** One challenge, for the screen a challenge link opens. */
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
    return res.status(200).json(await getDuelInviteForViewer(userId, inviteId));
  } catch (error) {
    return sendDuelError(res, error, "invites/view");
  }
}
