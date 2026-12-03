import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";

import { postRoadmapPublishedLog, roadmapPublishedLogId } from "./roadmapPublishedLog";

/** Just enough of Firestore for the feed row, over a flat map of paths. */
const fakeDb = (docs: Record<string, Record<string, unknown>>) => {
  const store = new Map(Object.entries(docs));
  const ref = (path: string) => ({
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    create: async (data: Record<string, unknown>) => {
      if (store.has(path)) throw Object.assign(new Error("exists"), { code: 6 });
      store.set(path, data);
    },
  });
  const db = {
    collection: (name: string) => ({ doc: (id: string) => ref(`${name}/${id}`) }),
  };
  return { db: db as unknown as Firestore, store };
};

const roadmap = {
  id: "r1",
  userId: "owner",
  title: "Blues lead in 8 weeks",
  level: "intermediate",
  visibility: "public" as const,
  phases: [
    { id: "p1", title: "One", order: 0, steps: [{}, {}] },
    { id: "p2", title: "Two", order: 1, steps: [{}] },
  ] as never,
};

const logPath = `logs/${roadmapPublishedLogId("r1")}`;
const seed = () =>
  fakeDb({ "users/owner": { displayName: "Cookie", avatar: "a.png", statistics: { lvl: 12 } } });

describe("postRoadmapPublishedLog", () => {
  it("posts one row for a public roadmap", async () => {
    const { db, store } = seed();
    expect(await postRoadmapPublishedLog(db, roadmap)).toBe(true);
    expect(store.get(logPath)).toMatchObject({
      type: "roadmap_published",
      uid: "owner",
      userName: "Cookie",
      roadmapId: "r1",
      roadmapTitle: "Blues lead in 8 weeks",
      stepCount: 3,
    });
  });

  it("posts nothing the second time", async () => {
    const { db } = seed();
    await postRoadmapPublishedLog(db, roadmap);
    expect(await postRoadmapPublishedLog(db, roadmap)).toBe(false);
  });

  it("posts nothing for a private roadmap", async () => {
    const { db, store } = seed();
    expect(await postRoadmapPublishedLog(db, { ...roadmap, visibility: "private" })).toBe(false);
    expect(store.has(logPath)).toBe(false);
  });

  it("waits until an assistant's public roadmap has its text", async () => {
    const { db, store } = seed();
    const unwritten = { ...roadmap, source: "mcp" as const };
    expect(await postRoadmapPublishedLog(db, unwritten)).toBe(false);
    expect(store.has(logPath)).toBe(false);
  });
});
