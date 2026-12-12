import { countHeldParts } from "feature/arsenal/data/fusion";
import { getPartLabel } from "feature/arsenal/data/partDefinitions";
import {
  getPartRequestRemaining,
  PART_REQUESTS_COLLECTION,
} from "feature/arsenal/data/partRequests";
import { subtractParts } from "feature/arsenal/data/workshop";
import type { PartId, PartTier, ScrapPart } from "feature/arsenal/types/arsenal.types";
import { addPartsToWallet } from "feature/arsenal/utils/scrap";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

/**
 * Sells pieces from the caller's wallet into somebody's part request.
 *
 * The parts move wallet to wallet and the seller is paid out of the request's
 * escrow, all in one transaction — the request, both wallets and the count of
 * what is still wanted are read together, so two sellers racing for the last
 * piece cannot both be paid for it.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken, requestId, qty } = req.body as {
    idToken: string;
    requestId: string;
    qty: number;
  };

  if (!idToken) return res.status(401).json({ error: "Unauthorized" });
  if (!requestId) return res.status(400).json({ error: "Missing requestId" });
  const wanted = Number(qty);
  if (!Number.isInteger(wanted) || wanted <= 0) {
    return res.status(400).json({ error: "Invalid quantity" });
  }

  let sellerId: string;
  try {
    const decoded = await auth.verifyIdToken(idToken);
    sellerId = decoded.uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const requestRef = firestore
      .collection(PART_REQUESTS_COLLECTION)
      .doc(requestId) as DocumentReference;
    const sellerRef = firestore
      .collection("users")
      .doc(sellerId) as DocumentReference;

    const result = await firestore.runTransaction(async (t: Transaction) => {
      const requestDoc = await t.get(requestRef);
      if (!requestDoc.exists) throw new Error("REQUEST_NOT_FOUND");
      const request = requestDoc.data()!;

      if (request.status !== "active") throw new Error("REQUEST_CLOSED");
      if (request.buyerId === sellerId) throw new Error("OWN_REQUEST");
      const remaining = getPartRequestRemaining(request as { qty: number; filled: number });
      if (wanted > remaining) throw new Error("TOO_MANY");

      const buyerRef = firestore
        .collection("users")
        .doc(request.buyerId) as DocumentReference;

      // All reads before any write.
      const sellerDoc = await t.get(sellerRef);
      if (!sellerDoc.exists) throw new Error("USER_NOT_FOUND");
      const buyerDoc = await t.get(buyerRef);
      if (!buyerDoc.exists) throw new Error("BUYER_NOT_FOUND");

      const partId: PartId = request.partId;
      const tier: PartTier = request.tier;
      const sellerData = sellerDoc.data()!;
      const sellerWallet: ScrapPart[] = sellerData.arsenal?.parts ?? [];
      if (countHeldParts(sellerWallet, partId, tier) < wanted) {
        throw new Error("NOT_ENOUGH_PARTS");
      }

      const moved: ScrapPart = { partId, tier, qty: wanted };
      const earned = request.price * wanted;
      const newSellerParts = subtractParts(sellerWallet, [moved]);
      const buyerWallet: ScrapPart[] = buyerDoc.data()!.arsenal?.parts ?? [];
      const filled = request.filled + wanted;
      const complete = filled >= request.qty;

      t.update(sellerRef, {
        "arsenal.parts": newSellerParts,
        "statistics.fame": FieldValue.increment(earned),
      });
      t.update(buyerRef, {
        "arsenal.parts": addPartsToWallet(buyerWallet, [moved]),
      });
      t.update(requestRef, {
        filled,
        ...(complete ? { status: "filled", closedAt: Date.now() } : {}),
      });

      return {
        earned,
        newSellerParts,
        buyerId: request.buyerId as string,
        partId,
        tier,
        sellerName: sellerData.displayName || "Someone",
        sellerAvatarUrl: sellerData.avatar || sellerData.photoURL || null,
        sellerFrame: sellerData.statistics?.lvl ?? 0,
      };
    });

    // Tell the buyer — the parts land in a wallet they may not look at for days.
    try {
      await firestore.collection("notifications").add({
        userId: result.buyerId,
        type: "marketplace_request_filled",
        senderId: sellerId,
        senderName: result.sellerName,
        senderAvatarUrl: result.sellerAvatarUrl,
        senderFrame: result.sellerFrame,
        itemName: `${wanted}× ${result.tier} ${getPartLabel(result.partId)}`,
        fameAwarded: result.earned,
        isRead: false,
        timestamp: FieldValue.serverTimestamp(),
      });
    } catch (notifError) {
      console.error("[marketplace/fill-part-request] notification failed:", notifError);
    }

    return res
      .status(200)
      .json({ fameEarned: result.earned, newParts: result.newSellerParts });
  } catch (error: any) {
    switch (error.message) {
      case "REQUEST_NOT_FOUND":
        return res.status(404).json({ error: "Request not found" });
      case "REQUEST_CLOSED":
        return res.status(409).json({ error: "This request is no longer open" });
      case "OWN_REQUEST":
        return res.status(400).json({ error: "This is your own request" });
      case "TOO_MANY":
        return res.status(409).json({ error: "The request wants fewer pieces now" });
      case "NOT_ENOUGH_PARTS":
        return res.status(400).json({ error: "You don't have enough of this part" });
      case "USER_NOT_FOUND":
      case "BUYER_NOT_FOUND":
        return res.status(404).json({ error: "User not found" });
      default:
        console.error("[marketplace/fill-part-request]", error);
        return res.status(500).json({ error: "Internal server error" });
    }
  }
}
