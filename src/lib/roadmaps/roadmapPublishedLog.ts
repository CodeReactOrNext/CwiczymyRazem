import type { Roadmap } from "feature/aiCoach/types/roadmap.types";
import type { FirebaseLogsRoadmapPublishedInterface } from "feature/logs/types/logs.type";
import type { Firestore } from "firebase-admin/firestore";

import { isRoadmapVisibleTo } from "./visibility";

/** Firestore's gRPC code for a document that already exists. */
const ALREADY_EXISTS = 6;

export const roadmapPublishedLogId = (roadmapId: string) =>
  `roadmap-published-${roadmapId}`;

type PublishedRoadmap = Pick<Roadmap, "id" | "userId" | "title" | "level"> &
  Partial<Pick<Roadmap, "visibility" | "source" | "phases">>;

/**
 * Puts "published a roadmap" in the activity feed once the roadmap is up for
 * everyone: public, and — for one an assistant writes step by step — written.
 * Once per roadmap ever: the row's id is the roadmap's, so going private and
 * public again, or a second save, posts nothing. Never throws — the roadmap is
 * already saved, and a missing feed row is not worth failing the request.
 * Returns whether a row was posted.
 */
export async function postRoadmapPublishedLog(
  db: Firestore,
  roadmap: PublishedRoadmap,
): Promise<boolean> {
  if (!roadmap.id || !roadmap.userId) return false;
  if (!isRoadmapVisibleTo(roadmap, null)) return false;

  try {
    const logRef = db.collection("logs").doc(roadmapPublishedLogId(roadmap.id));
    if ((await logRef.get()).exists) return false;

    const user = (await db.collection("users").doc(roadmap.userId).get()).data();
    if (!user) return false;

    const now = new Date().toISOString();
    const row: FirebaseLogsRoadmapPublishedInterface = {
      type: "roadmap_published",
      uid: roadmap.userId,
      userName: user.displayName || "Player",
      avatarUrl: user.avatar ?? null,
      userAvatarFrame: user.statistics?.lvl ?? 0,
      guildBadge: user.guildBadge ?? null,
      roadmapId: roadmap.id,
      roadmapTitle: roadmap.title,
      level: roadmap.level,
      stepCount: (roadmap.phases ?? []).reduce(
        (sum, phase) => sum + (phase.steps?.length ?? 0),
        0,
      ),
      // Plain ISO strings, like every other `logs` writer — the feed orders by `timestamp`.
      data: now,
      timestamp: now,
    };
    await logRef.create(row);
    return true;
  } catch (error) {
    if ((error as { code?: unknown })?.code === ALREADY_EXISTS) return false;
    console.error("[roadmapPublishedLog]", error);
    return false;
  }
}
