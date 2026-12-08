import { syncDiscordFeedback } from "lib/feedback/feedbackBoard";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Every ten minutes: files the posts people opened straight in the Discord
 * feedback forums as threads on the board (/feedback) — not the ones a Done or
 * Rejected tag already closed — and reads a batch of open threads' posts
 * again: reactions, replies, and a tag that closes them (paying the author
 * for a Done). A run that finds more than it takes leaves the rest for the
 * next one; nothing is filed or paid twice.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const done = await syncDiscordFeedback();
  return res.status(200).json(done);
}
