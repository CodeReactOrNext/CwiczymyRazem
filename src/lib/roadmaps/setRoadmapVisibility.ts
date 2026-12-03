import type { Roadmap, RoadmapVisibility } from "feature/aiCoach/types/roadmap.types";
import { communityDocId } from "feature/communityExercises/utils/communityToExercise";
import { isReadyToPublish } from "feature/communityExercises/utils/isReadyToPublish";
import type { DocumentReference, Firestore } from "firebase-admin/firestore";

import { postRoadmapPublishedLog } from "./roadmapPublishedLog";

const ROADMAPS_COLLECTION = "roadmaps";
const EXERCISES_COLLECTION = "communityExercises";

interface StoredRoadmap {
  userId?: string;
  phases?: { steps?: { suggestedExerciseId?: string }[] }[];
}

export type SetVisibilityResult =
  | { status: "ok"; published: number; notReady: string[] }
  | { status: "not_found" }
  | { status: "forbidden" };

/**
 * Makes a roadmap public or private, the owner's call. Going public takes the
 * owner's own private exercises on its steps public with it — the same rule
 * the MCP tools follow — so every player who starts it finds them in the
 * Community tab too. Exercises not ready to go public (no description or no
 * instruction) stay private and are named back; players on the roadmap can
 * still open them from its steps.
 */
export async function setRoadmapVisibility(
  db: Firestore,
  uid: string,
  roadmapId: string,
  visibility: RoadmapVisibility,
): Promise<SetVisibilityResult> {
  const ref = db.collection(ROADMAPS_COLLECTION).doc(roadmapId);
  const snap = await ref.get();
  const roadmap = snap.data() as StoredRoadmap | undefined;
  if (!roadmap) return { status: "not_found" };
  if (roadmap.userId !== uid) return { status: "forbidden" };

  const toPublish: DocumentReference[] = [];
  const notReady: string[] = [];
  if (visibility === "public") {
    const ids = [
      ...new Set(
        (roadmap.phases ?? [])
          .flatMap((phase) => phase.steps ?? [])
          .map((step) => communityDocId(step.suggestedExerciseId ?? ""))
          .filter((id): id is string => !!id && !id.includes("/")),
      ),
    ];
    const exercises = await Promise.all(
      ids.map(async (id) => {
        const exerciseRef = db.collection(EXERCISES_COLLECTION).doc(id);
        return { ref: exerciseRef, data: (await exerciseRef.get()).data() };
      }),
    );
    exercises.forEach(({ ref: exerciseRef, data }) => {
      if (!data || data.authorId !== uid || data.isPublic === true) return;
      if (isReadyToPublish(data as Parameters<typeof isReadyToPublish>[0])) {
        toPublish.push(exerciseRef);
      } else {
        notReady.push(String(data.title ?? exerciseRef.id));
      }
    });
  }

  const batch = db.batch();
  batch.update(ref, { visibility, updatedAt: new Date().toISOString() });
  toPublish.forEach((exerciseRef) =>
    batch.update(exerciseRef, { isPublic: true }),
  );
  await batch.commit();
  if (visibility === "public") {
    await postRoadmapPublishedLog(db, {
      ...(snap.data() as Roadmap),
      id: roadmapId,
      visibility,
    });
  }
  return { status: "ok", published: toPublish.length, notReady };
}
