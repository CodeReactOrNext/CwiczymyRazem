import type { NextApiRequest, NextApiResponse } from "next";
import { fetchEnrichmentData } from "utils/enrichment/enrichment.util";
import { firestore } from "utils/firebase/api/firebase.config";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const password = req.headers["x-admin-password"] || req.body.password;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminPassword || password !== adminPassword) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // Unverified songs only. (`onlyMissingSpotify` from the panel scanned the
    // same set — Firestore can't query for a missing field.)
    const querySnapshot = await firestore
      .collection("songs")
      .where("isVerified", "!=", true)
      .get();

    if (querySnapshot.empty) {
      return res.status(200).json({ success: true, count: 0 });
    }

    let processedCount = 0;
    
    // Process songs sequentially to respect API rate limits
    for (const songDoc of querySnapshot.docs) {
      try {
        const songData = songDoc.data();
        const enrichment = await fetchEnrichmentData(songData.artist, songData.title);

        await songDoc.ref.update({
          coverUrl: enrichment.coverUrl || null,
          isVerified: !!enrichment.isVerified,
          coverAttempted: true,
          genres: enrichment.genres || [],
          spotifyId: enrichment.spotifyId || null,
        });

        processedCount++;
        // Small delay to avoid hammering external APIs too hard
        await new Promise(r => setTimeout(r, 400));
      } catch (err: any) {
        console.error(`Failed to enrich song ${songDoc.id}:`, err?.message || err);
      }
    }

    return res.status(200).json({ success: true, count: processedCount });
  } catch (error: any) {
    console.error("Batch Enrichment Error:", error);
    return res.status(500).json({ error: error.message });
  }
}
