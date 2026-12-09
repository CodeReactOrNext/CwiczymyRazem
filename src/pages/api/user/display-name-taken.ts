import type { NextApiRequest, NextApiResponse } from "next";
import { firestore } from "utils/firebase/api/firebase.config";

/** Longest name the check bothers looking up — nobody's nick is longer. */
const MAX_NAME_LENGTH = 64;

/**
 * Is this display name already in use? Signup asks before the account exists,
 * so the caller may be signed out; the Firestore rules keep `users` closed to
 * signed-out readers, so the lookup runs here and answers yes or no only.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { name } = req.query;
  if (typeof name !== "string" || !name || name.length > MAX_NAME_LENGTH) {
    return res.status(400).json({ error: "Invalid name" });
  }

  try {
    const snapshot = await firestore
      .collection("users")
      .where("displayName", "==", name)
      .limit(1)
      .get();
    return res.status(200).json({ taken: !snapshot.empty });
  } catch (error) {
    console.error("display-name-taken:", error);
    return res.status(500).json({ error: "Lookup failed" });
  }
}
