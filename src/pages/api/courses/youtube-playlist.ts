import { parsePlaylistId } from "feature/courses/utils/youtubePlaylist";
import { fetchYoutubePlaylist, PlaylistNotFoundError } from "lib/courses/fetchYoutubePlaylist";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "utils/firebase/api/firebase.config";

/**
 * Reads a YouTube playlist for "Add a course". Nothing is stored: the course
 * itself is kept in the player's browser (feature/courses/services/youtubeCourses).
 * Signed-in players only, so the YouTube quota isn't open to the internet.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { idToken, playlist } = req.body ?? {};
  if (!idToken) return res.status(401).json({ error: "Please include id token" });
  try {
    await auth.verifyIdToken(idToken);
  } catch {
    return res.status(401).json({ error: "Invalid id token" });
  }

  const playlistId = typeof playlist === "string" ? parsePlaylistId(playlist) : null;
  if (!playlistId) return res.status(400).json({ error: "Not a playlist link" });

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "No API key configured" });

  try {
    const data = await fetchYoutubePlaylist(playlistId, apiKey);
    if (data.videos.length === 0) return res.status(404).json({ error: "Playlist is empty" });
    return res.status(200).json(data);
  } catch (error) {
    if (error instanceof PlaylistNotFoundError) {
      return res.status(404).json({ error: "Playlist not found" });
    }
    console.error("youtube playlist fetch failed:", error);
    return res.status(502).json({ error: "Failed to read the playlist" });
  }
}
