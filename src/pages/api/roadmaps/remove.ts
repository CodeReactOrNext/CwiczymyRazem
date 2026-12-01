import { deleteOwnRoadmap, leaveRoadmap } from "lib/roadmaps/removeRoadmap";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

const STATUS = { ok: 200, not_found: 404, forbidden: 403 } as const;

/**
 * Removes a roadmap from the player's list. `delete` takes a roadmap they
 * generated away for good, with every run through it; `leave` drops their own
 * progress on any roadmap (curated or another player's). The client SDK may
 * not delete either document (see firestore.rules), so it happens here.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, roadmapId, action } = req.body as {
    idToken?: string;
    roadmapId?: string;
    action?: string;
  };
  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (
    typeof roadmapId !== "string" ||
    !roadmapId ||
    roadmapId.length > 200 ||
    roadmapId.includes("/") ||
    (action !== "delete" && action !== "leave")
  ) {
    return res.status(400).json({ error: "Bad request" });
  }

  let uid: string;
  try {
    uid = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const result =
      action === "delete"
        ? await deleteOwnRoadmap(firestore, uid, roadmapId)
        : await leaveRoadmap(firestore, uid, roadmapId);
    return res.status(STATUS[result]).json({ result });
  } catch (error) {
    console.error("[roadmaps/remove]", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
