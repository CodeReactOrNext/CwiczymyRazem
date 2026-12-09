import { announceSongLog, buildSongLog } from "feature/logs/services/addSongsLog.service";
import { RATE_SONG_FAME_REWARD } from "feature/songs/constants/rating.constants";
import type { Song } from "feature/songs/types/songs.type";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth, firestore } from "utils/firebase/api/firebase.config";

export interface RateSongInput {
  songId: string;
  rating: number;
  title: string;
  artist: string;
  avatarUrl?: string; // Optional, might be in user token but sent for simplicity or derived
  token: any; // User token for auth verification
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  try {
    const { songId, rating, title, artist, avatarUrl, token } = req.body;

    if (!token) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // ... (token verification remains same) ...
    const tokenString = token.token || token;
    let userId = "";
    try {
      const decodedToken = await auth.verifyIdToken(tokenString);
      userId = decodedToken.uid;
    } catch (e) {
      console.error("Token verification failed", e);
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (typeof songId !== "string" || !songId) {
      return res.status(400).json({ message: "Missing songId" });
    }
    if (typeof rating !== "number" || !Number.isFinite(rating) || rating < 1 || rating > 10) {
      return res.status(400).json({ message: "Invalid rating" });
    }

    const songRef = firestore.collection("songs").doc(songId);
    const songDoc = await songRef.get();

    if (!songDoc.exists) {
      return res.status(404).json({ message: "Song not found" });
    }

    const song = songDoc.data() as Song;
    const difficulties = song.difficulties || [];

    const existingRatingIndex = difficulties.findIndex((d) => d.userId === userId);
    const isNewRating = existingRatingIndex === -1;

    let newDifficulties;
    if (isNewRating) {
      newDifficulties = [
        ...difficulties,
        {
          userId,
          rating,
          date: Timestamp.now(),
        }
      ];
    } else {
      newDifficulties = difficulties.map(d => {
        if (d.userId === userId) {
          return {
            ...d,
            rating,
            date: Timestamp.now()
          };
        }
        return d;
      });
    }

    const avgDifficulty =
      newDifficulties.reduce((acc, curr) => acc + curr.rating, 0) /
      (newDifficulties.length || 1);

    // Determine final tier
    const getTierFromDifficulty = (diff: number): string => {
      if (diff === 0) return "?";
      if (diff >= 9) return "S";
      if (diff >= 7.5) return "A";
      if (diff >= 6) return "B";
      if (diff >= 4) return "C";
      return "D";
    };

    const finalTier = getTierFromDifficulty(avgDifficulty);

    // Update Song
    await songRef.update({
      difficulties: newDifficulties,
      avgDifficulty,
      tier: finalTier
    });

    // Award Fame ONLY if new rating
    let addedFame = 0;
    if (isNewRating) {
      await firestore.collection("users").doc(userId).update({
        "statistics.fame": FieldValue.increment(RATE_SONG_FAME_REWARD)
      });
      addedFame = RATE_SONG_FAME_REWARD;
    }

    // Add Log ...
    // "difficulty_rate" stays off the Activity feed (see isFeedSongStatus), so
    // the rating is only announced on Discord.
    const userData = (await firestore.collection("users").doc(userId).get()).data();
    if (userData) {
      await announceSongLog(
        buildSongLog(userData, {
          uid: userId,
          data: new Date().toISOString(),
          songTitle: title,
          songArtist: artist,
          songId,
          status: "difficulty_rate",
          avatarUrl,
          difficulty_rate: rating,
        }),
        rating
      );
    }

    return res.status(200).json({
      success: true,
      difficulties: newDifficulties,
      avgDifficulty,
      tier: finalTier,
      addedFame
    });

  } catch (error) {
    console.error("Error in rate song API:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}
