import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";

import { setRoadmapVisibility } from "./setRoadmapVisibility";

/** Just enough of Firestore for setRoadmapVisibility, over a flat map of paths. */
const fakeDb = (docs: Record<string, Record<string, unknown>>) => {
  const store = new Map(Object.entries(docs));
  const ref = (path: string) => ({
    path,
    id: path.split("/")[1],
    get: async () => ({ data: () => store.get(path) }),
  });
  const db = {
    collection: (name: string) => ({
      doc: (id: string) => ref(`${name}/${id}`),
    }),
    batch: () => {
      const pending: [string, Record<string, unknown>][] = [];
      return {
        update: (r: { path: string }, data: Record<string, unknown>) =>
          void pending.push([r.path, data]),
        commit: async () =>
          pending.forEach(([path, data]) =>
            store.set(path, { ...store.get(path), ...data }),
          ),
      };
    },
  };
  return { db: db as unknown as Firestore, store };
};

const ready = {
  authorId: "owner",
  isPublic: false,
  title: "Ready",
  description: "What it trains",
  instructions: ["Play it slowly"],
};

const seed = () =>
  fakeDb({
    "roadmaps/r1": {
      userId: "owner",
      visibility: "private",
      phases: [
        {
          steps: [
            { suggestedExerciseId: "community-ready" },
            { suggestedExerciseId: "community-draft" },
            { suggestedExerciseId: "community-theirs" },
            { suggestedExerciseId: "community-ready" },
            { suggestedExerciseId: "library-exercise" },
          ],
        },
      ],
    },
    "communityExercises/ready": ready,
    "communityExercises/draft": { ...ready, title: "Draft", instructions: [] },
    "communityExercises/theirs": { ...ready, authorId: "someone" },
  });

describe("setRoadmapVisibility", () => {
  it("publishes the owner's ready exercises with the roadmap", async () => {
    const { db, store } = seed();
    const result = await setRoadmapVisibility(db, "owner", "r1", "public");
    expect(result).toEqual({ status: "ok", published: 1, notReady: ["Draft"] });
    expect(store.get("roadmaps/r1")?.visibility).toBe("public");
    expect(store.get("communityExercises/ready")?.isPublic).toBe(true);
    expect(store.get("communityExercises/draft")?.isPublic).toBe(false);
    expect(store.get("communityExercises/theirs")?.isPublic).toBe(false);
  });

  it("going private leaves the exercises as they are", async () => {
    const { db, store } = seed();
    const result = await setRoadmapVisibility(db, "owner", "r1", "private");
    expect(result).toEqual({ status: "ok", published: 0, notReady: [] });
    expect(store.get("communityExercises/ready")?.isPublic).toBe(false);
  });

  it("refuses anyone but the owner", async () => {
    const { db, store } = seed();
    expect(await setRoadmapVisibility(db, "someone", "r1", "public")).toEqual({
      status: "forbidden",
    });
    expect(store.get("roadmaps/r1")?.visibility).toBe("private");
  });

  it("says when the roadmap is gone", async () => {
    const { db } = seed();
    expect(await setRoadmapVisibility(db, "owner", "nope", "public")).toEqual({
      status: "not_found",
    });
  });
});
