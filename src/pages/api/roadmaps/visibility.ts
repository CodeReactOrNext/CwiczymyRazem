import { setRoadmapVisibility } from "lib/roadmaps/setRoadmapVisibility";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * The owner switching their roadmap between public and private. Runs on the
 * Admin SDK because going public also publishes the owner's exercises on its
 * steps (see setRoadmapVisibility).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, roadmapId, visibility } = req.body as {
    idToken?: string;
    roadmapId?: string;
    visibility?: string;
  };
  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (
    typeof roadmapId !== "string" ||
    !roadmapId ||
    roadmapId.length > 200 ||
    roadmapId.includes("/") ||
    (visibility !== "public" && visibility !== "private")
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
    const result = await setRoadmapVisibility(
      firestore,
      uid,
      roadmapId,
      visibility,
    );
    if (result.status === "not_found") {
      return res.status(404).json({ error: "Roadmap not found" });
    }
    if (result.status === "forbidden") {
      return res.status(403).json({ error: "Forbidden" });
    }
    return res
      .status(200)
      .json({ published: result.published, notReady: result.notReady });
  } catch (error) {
    console.error("[roadmaps/visibility]", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
