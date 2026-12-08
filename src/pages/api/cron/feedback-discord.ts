import { importDiscordFeedbackPosts } from "lib/feedback/feedbackBoard";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Every ten minutes: files the posts people opened straight in the Discord
 * feedback forums as threads on the board (/feedback). A post already there
 * is never filed twice; a run that finds more than it takes leaves the rest
 * for the next one.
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

  const done = await importDiscordFeedbackPosts();
  return res.status(200).json(done);
}
