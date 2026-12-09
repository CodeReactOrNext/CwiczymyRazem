import { describe, expect, it, vi } from "vitest";

const writes: { path: string; op: "set" | "update"; data: unknown }[] = [];

const docRef = (path: string) => ({
  get: vi.fn(async () => ({ exists: path === "users/u1/seasonalAchievements/2026-12" })),
  set: vi.fn(async (data: unknown) => void writes.push({ path, op: "set", data })),
  update: vi.fn(async (data: unknown) => void writes.push({ path, op: "update", data })),
});

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    doc: (path: string) => docRef(path),
    collection: (name: string) => ({ doc: (id: string) => docRef(`${name}/${id}`) }),
  },
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { increment: (n: number) => ({ increment: n }) },
  Timestamp: { now: () => "NOW" },
}));
vi.mock("feature/logger/Logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { assignSeasonalAchievements, awardSeasonFame, hasSeasonalAchievement } =
  await import("./seasonRewards");

const player = (uid: string, points = 10) => ({ uid, displayName: uid, points, level: 1 });

describe("seasonRewards", () => {
  it("pays Fame by place, skipping placeholder seeds without shifting places", async () => {
    writes.length = 0;
    await awardSeasonFame([player("u1"), player("player-1"), player("u3")], "2026-12");
    expect(writes).toEqual([
      { path: "users/u1", op: "update", data: { "statistics.fame": { increment: 2000 } } },
      { path: "users/u3", op: "update", data: { "statistics.fame": { increment: 800 } } },
    ]);
  });

  it("stamps each ranked player's medal with their place and points", async () => {
    writes.length = 0;
    const count = await assignSeasonalAchievements([player("u1", 90), player("u2", 40)], "2026-12");
    expect(count).toBe(2);
    expect(writes).toEqual([
      {
        path: "users/u1/seasonalAchievements/2026-12",
        op: "set",
        data: { seasonId: "2026-12", place: 1, points: 90, achievedAt: "NOW" },
      },
      {
        path: "users/u2/seasonalAchievements/2026-12",
        op: "set",
        data: { seasonId: "2026-12", place: 2, points: 40, achievedAt: "NOW" },
      },
    ]);
  });

  it("knows who already has this season's medal", async () => {
    expect(await hasSeasonalAchievement("u1", "2026-12")).toBe(true);
    expect(await hasSeasonalAchievement("u2", "2026-12")).toBe(false);
  });
});
