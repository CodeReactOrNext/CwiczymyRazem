import { Index } from "@upstash/vector";
import type { YouTubeLesson, YouTubeLessonStatus } from "feature/aiCoach/types/youtubeLesson.types";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { firestore } from "utils/firebase/api/firebase.config";

const LESSONS_COLLECTION = "youtubeLessons";
const PAGE_SIZE = 20;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const password = req.headers["x-admin-password"] || req.body?.password || req.query?.password;
  if (!process.env.ADMIN_PASSWORD || password !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const lessonsRef = firestore.collection(LESSONS_COLLECTION);

  // GET – list lessons with optional status filter + stats
  if (req.method === "GET") {
    const statusFilter = req.query.status as YouTubeLessonStatus | "all" | undefined;
    const pageLimit = Math.min(parseInt(req.query.limit as string) || PAGE_SIZE, 100);

    try {
      // Stats
      const [rawCount, indexedCount, rejectedCount] = await Promise.all([
        lessonsRef.where("status", "==", "raw").count().get(),
        lessonsRef.where("status", "==", "indexed").count().get(),
        lessonsRef.where("status", "==", "rejected").count().get(),
      ]);

      const stats = {
        raw: rawCount.data().count,
        indexed: indexedCount.data().count,
        rejected: rejectedCount.data().count,
        total: rawCount.data().count + indexedCount.data().count + rejectedCount.data().count,
      };

      // Lessons
      const q =
        statusFilter && statusFilter !== "all"
          ? lessonsRef.where("status", "==", statusFilter).limit(pageLimit)
          : lessonsRef.limit(pageLimit);

      const snap = await q.get();
      const lessons = snap.docs.map((d: QueryDocumentSnapshot) => d.data() as YouTubeLesson);

      return res.status(200).json({ lessons, stats });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  // PATCH – update lesson status (approve/reject/re-index)
  if (req.method === "PATCH") {
    const { videoId, status } = req.body as { videoId: string; status: YouTubeLessonStatus };

    if (!videoId || !["raw", "indexed", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Invalid videoId or status" });
    }

    try {
      await lessonsRef.doc(videoId).update({ status });

      // If rejecting an indexed lesson, also remove from Upstash
      if (status === "rejected") {
        const upstashUrl = process.env.UPSTASH_VECTOR_REST_URL;
        const upstashToken = process.env.UPSTASH_VECTOR_REST_TOKEN;
        if (upstashUrl && upstashToken) {
          const vectorIndex = new Index({ url: upstashUrl, token: upstashToken });
          await vectorIndex.delete(videoId);
        }
      }

      return res.status(200).json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}
