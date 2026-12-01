import { listCourseSessions } from "lib/courses/courseSessions";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "utils/firebase/api/firebase.config";

/**
 * The signed-in player's own course sessions, keyed by report id: which course
 * and lessons each one covered. Only the owner can ask: the collection is
 * closed to the client SDK (see lib/courses/courseSessions).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { idToken } = req.body ?? {};
  if (!idToken) return res.status(401).json({ error: "Please include id token" });

  let uid: string;
  try {
    ({ uid } = await auth.verifyIdToken(idToken));
  } catch {
    return res.status(401).json({ error: "Invalid id token" });
  }

  return res.status(200).json({ sessions: await listCourseSessions(uid) });
}
