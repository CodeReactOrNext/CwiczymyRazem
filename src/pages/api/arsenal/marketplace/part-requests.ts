import { PART_REQUESTS_COLLECTION } from "feature/arsenal/data/partRequests";
import type { PartRequest } from "feature/arsenal/types/marketplace.types";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

const REQUESTS_LIMIT = 100;

/**
 * Open part requests, newest first.
 *
 * A single equality filter, sorted here rather than in the query, so it needs
 * no composite index. The board is small — three open requests a player at most.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken } = req.body as { idToken: string };
  if (!idToken) return res.status(401).json({ error: "Unauthorized" });

  try {
    await auth.verifyIdToken(idToken);
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const snapshot = await firestore
      .collection(PART_REQUESTS_COLLECTION)
      .where("status", "==", "active")
      .limit(REQUESTS_LIMIT)
      .get();

    const requests = snapshot.docs
      .map(
        (doc: FirebaseFirestore.QueryDocumentSnapshot) =>
          ({ id: doc.id, ...doc.data() }) as PartRequest,
      )
      .sort((a: PartRequest, b: PartRequest) => b.createdAt - a.createdAt);

    return res.status(200).json({ requests });
  } catch (error) {
    console.error("[marketplace/part-requests]", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
