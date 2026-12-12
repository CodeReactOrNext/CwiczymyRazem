import {
  getPartRequestEscrow,
  MAX_OPEN_PART_REQUESTS,
  PART_REQUEST_FEE,
  PART_REQUESTS_COLLECTION,
  validatePartRequest,
} from "feature/arsenal/data/partRequests";
import type { PartId, PartTier } from "feature/arsenal/types/arsenal.types";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * Puts up a part request: "N pieces of this part and tier, at P Fame each".
 *
 * The whole price goes into escrow on the request doc now, with the fee on top,
 * so a seller who fills it is paid from Fame that is already set aside — never
 * from a buyer who has spent it since.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, partId, tier, qty, price } = req.body as {
    idToken: string;
    partId: PartId;
    tier: PartTier;
    qty: number;
    price: number;
  };

  if (!idToken) return res.status(401).json({ error: "Unauthorized" });

  const invalid = validatePartRequest({ partId, tier, qty, price });
  if (invalid) return res.status(400).json({ error: invalid });

  let userId: string;
  try {
    const decoded = await auth.verifyIdToken(idToken);
    userId = decoded.uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const escrow = getPartRequestEscrow(qty, price);
  const cost = escrow + PART_REQUEST_FEE;

  try {
    const userRef = firestore
      .collection("users")
      .doc(userId) as DocumentReference;
    const requestRef = firestore.collection(PART_REQUESTS_COLLECTION).doc();
    const openQuery = firestore
      .collection(PART_REQUESTS_COLLECTION)
      .where("buyerId", "==", userId)
      .where("status", "==", "active");

    const newFame = await firestore.runTransaction(async (t: Transaction) => {
      const userDoc = await t.get(userRef);
      if (!userDoc.exists) throw new Error("USER_NOT_FOUND");
      const open = await t.get(openQuery);
      if (open.size >= MAX_OPEN_PART_REQUESTS) throw new Error("TOO_MANY");

      const data = userDoc.data()!;
      const currentFame: number = data.statistics?.fame || 0;
      if (currentFame < cost) throw new Error("INSUFFICIENT_FAME");

      t.update(userRef, { "statistics.fame": currentFame - cost });
      t.set(requestRef, {
        buyerId: userId,
        buyerName: data.displayName || "Unknown",
        buyerAvatarUrl: data.avatar || null,
        buyerFrame: data.statistics?.lvl ?? 0,
        partId,
        tier,
        qty,
        filled: 0,
        price,
        status: "active",
        createdAt: Date.now(),
      });

      return currentFame - cost;
    });

    return res.status(200).json({ requestId: requestRef.id, newFame });
  } catch (error: any) {
    switch (error.message) {
      case "USER_NOT_FOUND":
        return res.status(404).json({ error: "User not found" });
      case "TOO_MANY":
        return res.status(400).json({
          error: `You can have ${MAX_OPEN_PART_REQUESTS} open requests at a time`,
        });
      case "INSUFFICIENT_FAME":
        return res.status(400).json({ error: "Not enough Fame" });
      default:
        console.error("[marketplace/request-parts]", error);
        return res.status(500).json({ error: "Internal server error" });
    }
  }
}
