import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";

import { deleteOwnRoadmap, leaveRoadmap } from "./removeRoadmap";

/** Just enough of Firestore for these two functions, over a flat map of paths. */
const fakeDb = (docs: Record<string, Record<string, unknown>>) => {
  const store = new Map(Object.entries(docs));
  const ref = (path: string) => ({
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    delete: async () => void store.delete(path),
  });
  const db = {
    collection: (name: string) => ({
      doc: (id: string) => ref(`${name}/${id}`),
      where: (field: string, _op: string, value: unknown) => ({
        get: async () => ({
          docs: [...store.entries()]
            .filter(
              ([path, data]) =>
                path.startsWith(`${name}/`) && data[field] === value,
            )
            .map(([path]) => ({ ref: ref(path) })),
        }),
      }),
    }),
    batch: () => {
      const pending: string[] = [];
      return {
        delete: (r: { path: string }) => void pending.push(r.path),
        commit: async () => pending.forEach((path) => store.delete(path)),
      };
    },
  };
  return { db: db as unknown as Firestore, store };
};

const seed = () =>
  fakeDb({
    "roadmaps/r1": { userId: "owner" },
    "roadmaps/r2": { userId: "someone" },
    "userRoadmapProgress/owner_r1": { userId: "owner", roadmapId: "r1" },
    "userRoadmapProgress/fan_r1": { userId: "fan", roadmapId: "r1" },
    "userRoadmapProgress/fan_r2": { userId: "fan", roadmapId: "r2" },
    "userRoadmapProgress/fan_curated": { userId: "fan", roadmapId: "curated" },
  });

describe("deleteOwnRoadmap", () => {
  it("deletes the roadmap and every run through it", async () => {
    const { db, store } = seed();
    expect(await deleteOwnRoadmap(db, "owner", "r1")).toBe("ok");
    expect([...store.keys()].sort()).toEqual([
      "roadmaps/r2",
      "userRoadmapProgress/fan_curated",
      "userRoadmapProgress/fan_r2",
    ]);
  });

  it("refuses a roadmap that is somebody else's", async () => {
    const { db, store } = seed();
    expect(await deleteOwnRoadmap(db, "fan", "r1")).toBe("forbidden");
    expect(store.has("roadmaps/r1")).toBe(true);
  });

  it("says when there is nothing to delete", async () => {
    const { db } = seed();
    expect(await deleteOwnRoadmap(db, "owner", "nope")).toBe("not_found");
  });
});

describe("leaveRoadmap", () => {
  it("drops only the player's own progress", async () => {
    const { db, store } = seed();
    expect(await leaveRoadmap(db, "fan", "r1")).toBe("ok");
    expect(store.has("userRoadmapProgress/fan_r1")).toBe(false);
    expect(store.has("userRoadmapProgress/owner_r1")).toBe(true);
    expect(store.has("roadmaps/r1")).toBe(true);
  });

  it("works for a curated roadmap", async () => {
    const { db, store } = seed();
    await leaveRoadmap(db, "fan", "curated");
    expect(store.has("userRoadmapProgress/fan_curated")).toBe(false);
  });
});
