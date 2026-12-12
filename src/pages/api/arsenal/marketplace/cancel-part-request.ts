import {
  getPartRequestEscrow,
  getPartRequestRemaining,
  PART_REQUESTS_COLLECTION,
} from "feature/arsenal/data/partRequests";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * Calls off a part request. Whatever escrow the unfilled pieces still hold goes
 * back to the buyer; pieces already handed over stay theirs, and the fee is not
 * returned — the same terms as taking a listing down.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, requestId } = req.body as {
    idToken: string;
    requestId: string;
  };

  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (!requestId) return res.status(400).json({ error: "Missing requestId" });

  let userId: string;
  try {
    const decoded = await auth.verifyIdToken(idToken);
    userId = decoded.uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const requestRef = firestore
      .collection(PART_REQUESTS_COLLECTION)
      .doc(requestId) as DocumentReference;
    const userRef = firestore
      .collection("users")
      .doc(userId) as DocumentReference;

    const refunded = await firestore.runTransaction(async (t: Transaction) => {
      const requestDoc = await t.get(requestRef);
      if (!requestDoc.exists) throw new Error("REQUEST_NOT_FOUND");
      const request = requestDoc.data()!;

      if (request.buyerId !== userId) throw new Error("NOT_OWNER");
      if (request.status !== "active") throw new Error("REQUEST_CLOSED");

      const refund = getPartRequestEscrow(
        getPartRequestRemaining(request as { qty: number; filled: number }),
        request.price,
      );

      if (refund > 0) {
        t.update(userRef, { "statistics.fame": FieldValue.increment(refund) });
      }
      t.update(requestRef, { status: "cancelled", closedAt: Date.now() });
      return refund;
    });

    return res.status(200).json({ refunded });
  } catch (error: any) {
    switch (error.message) {
      case "REQUEST_NOT_FOUND":
        return res.status(404).json({ error: "Request not found" });
      case "NOT_OWNER":
        return res.status(403).json({ error: "Not your request" });
      case "REQUEST_CLOSED":
        return res.status(409).json({ error: "This request is no longer open" });
      default:
        console.error("[marketplace/cancel-part-request]", error);
        return res.status(500).json({ error: "Internal server error" });
    }
  }
}
