import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

interface StoredStep {
  suggestedExerciseId?: string;
}

interface StoredRoadmap {
  userId?: string;
  visibility?: string;
  phases?: { steps?: StoredStep[] }[];
}

/**
 * A community exercise opened from a step of somebody else's roadmap. The
 * exercise may be private — written by the owner's assistant for their own
 * roadmap, or kept private when the roadmap was made public in the app — so
 * the client SDK cannot read it. It is handed out here only when the roadmap
 * is public (or the caller's own) and one of its steps points at it; it stays
 * out of the Community tab and private everywhere else.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, roadmapId, exerciseId } = req.body as {
    idToken?: string;
    roadmapId?: string;
    exerciseId?: string;
  };
  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (
    typeof roadmapId !== "string" ||
    typeof exerciseId !== "string" ||
    !roadmapId ||
    !exerciseId ||
    roadmapId.includes("/") ||
    exerciseId.includes("/")
  ) {
    return res.status(400).json({ error: "Missing roadmapId or exerciseId" });
  }

  let userId: string;
  try {
    userId = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const roadmapDoc = await firestore.collection("roadmaps").doc(roadmapId).get();
    const roadmap = roadmapDoc.data() as StoredRoadmap | undefined;
    if (!roadmap) return res.status(404).json({ error: "Roadmap not found" });
    if (roadmap.visibility === "private" && roadmap.userId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const linked = (roadmap.phases ?? []).some((phase) =>
      (phase.steps ?? []).some(
        (step) => step.suggestedExerciseId === `community-${exerciseId}`,
      ),
    );
    if (!linked) return res.status(403).json({ error: "Forbidden" });

    const exerciseDoc = await firestore
      .collection("communityExercises")
      .doc(exerciseId)
      .get();
    if (!exerciseDoc.exists) {
      return res.status(404).json({ error: "Exercise not found" });
    }
    // Timestamps are left out: the practice session does not read them.
    const { createdAt: _createdAt, updatedAt: _updatedAt, ...data } =
      exerciseDoc.data() ?? {};
    return res.status(200).json({ exercise: { id: exerciseDoc.id, ...data } });
  } catch (error) {
    console.error("[community-exercises/roadmap-step]", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
