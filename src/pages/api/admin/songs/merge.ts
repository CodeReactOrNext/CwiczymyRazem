import { FieldValue } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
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

  const { sourceId, targetId } = req.body;

  if (!sourceId || !targetId) {
    return res.status(400).json({ error: "Missing sourceId or targetId" });
  }

  if (sourceId === targetId) {
    return res.status(400).json({ error: "Source and target IDs must be different" });
  }

  try {
    const sourceSongRef = firestore.collection("songs").doc(sourceId);
    const targetSongRef = firestore.collection("songs").doc(targetId);

    const [sourceSnap, targetSnap] = await Promise.all([
      sourceSongRef.get(),
      targetSongRef.get()
    ]);

    if (!sourceSnap.exists || !targetSnap.exists) {
      return res.status(404).json({ error: "One or both songs not found" });
    }

    const sourceData = sourceSnap.data() || {};
    const practicingUsers = sourceData.practicingUsers || [];

    console.log(`Merging ${practicingUsers.length} users from ${sourceId} to ${targetId}`);

    // Process user assignment migration
    for (const userId of practicingUsers) {
      const sourceUserSongRef = firestore.doc(`users/${userId}/userSongs/${sourceId}`);
      const targetUserSongRef = firestore.doc(`users/${userId}/userSongs/${targetId}`);

      const [sUserSnap, tUserSnap] = await Promise.all([
        sourceUserSongRef.get(),
        targetUserSongRef.get()
      ]);

      if (sUserSnap.exists) {
        const sData = sUserSnap.data();
        
        if (!tUserSnap.exists) {
          await targetUserSongRef.set({
            ...sData,
            songId: targetId,
            lastUpdated: FieldValue.serverTimestamp()
          });
        } 
        else {
          const tData = tUserSnap.data() || {};
          const statusOrder = { 'learned': 3, 'learning': 2, 'wantToLearn': 1 };
          const sStatus = sData?.status as keyof typeof statusOrder || 'wantToLearn';
          const tStatus = tData?.status as keyof typeof statusOrder || 'wantToLearn';

          if ((statusOrder[sStatus] || 0) > (statusOrder[tStatus] || 0)) {
            await targetUserSongRef.update({
              status: sStatus,
              lastUpdated: FieldValue.serverTimestamp()
            });
          }
        }

        await sourceUserSongRef.delete();
      }
    }

    const targetData = targetSnap.data() || {};
    const existingUsers = targetData.practicingUsers || [];
    const combinedUsers = Array.from(new Set([...existingUsers, ...practicingUsers]));

    await targetSongRef.update({
      practicingUsers: combinedUsers,
      popularity: combinedUsers.length
    });

    await sourceSongRef.delete();

    return res.status(200).json({ 
      success: true, 
      count: practicingUsers.length,
      message: `Successfully merged ${practicingUsers.length} users and deleted duplicate song.`
    });

  } catch (error: any) {
    console.error("Merge Songs API Error:", error);
    return res.status(500).json({ error: error.message });
  }
}

