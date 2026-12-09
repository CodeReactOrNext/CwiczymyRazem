import { FieldValue } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The report route has no Firebase sign-in, so every read and write it makes
 * must go through the Admin SDK — the client SDK is refused by the rules for a
 * signed-out caller, which is how reports stopped saving on 2026-12-09.
 */

type Write = { op: "set" | "update"; path: string; data: any; opts?: unknown };

const docs = new Map<string, Record<string, unknown>>();
const writes: Write[] = [];
let autoId = 0;

// An in-memory stand-in for the Admin SDK: reads come from `docs`, writes are
// recorded in `writes`. `collection` takes the path of the collection.
const collectionRef = (collectionPath: string) => {
  const docRef = (path: string): any => ({
    id: path.split("/").pop(),
    path,
    get: async () => ({
      exists: docs.has(path),
      data: () => docs.get(path),
    }),
    set: async (data: unknown, opts?: unknown) => {
      writes.push({ op: "set", path, data, opts });
    },
    update: async (data: unknown) => {
      writes.push({ op: "update", path, data });
    },
    collection: (name: string) => collectionRef(`${path}/${name}`),
  });
  return {
    doc: (id?: string) =>
      docRef(`${collectionPath}/${id ?? `auto-${++autoId}`}`),
  };
};

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: { collection: (name: string) => collectionRef(name) },
}));
// Present only so an accidental client-SDK call would have nothing to talk to.
vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));
vi.mock("feature/discordBot/formatters/formatDiscordMessage", () => ({
  formatDiscordMessage: vi.fn(async () => ({})),
}));
vi.mock("feature/discordBot/utils/discord.utils", () => ({
  sendDiscordMessage: vi.fn(async () => undefined),
}));

const { firebaseGetUserData, firebaseSetUserExerciseRaprot } =
  await import("./setUserExerciseRaport");
const { firebaseUpdateUserStats } = await import("./updateUserStats");
const { buildSeasonalStatsRow } = await import("./updateSeasonalStats");
const { firebaseAddLogReport } =
  await import("feature/logs/services/addLogReport.service");

const TIME = {
  techniqueTime: 600_000,
  theoryTime: 0,
  hearingTime: 120_000,
  creativityTime: 0,
  sumTime: 720_000,
};

const STATS = {
  lvl: 4,
  points: 900,
  sessionCount: 12,
  habitsCount: 3,
  dayWithoutBreak: 5,
  actualDayWithoutBreak: 5,
  maxPoints: 120,
  currentLevelMaxPoints: 1000,
  lastReportDate: "2026-12-09T18:00:00.000Z",
  achievements: [],
  time: {
    technique: 1,
    theory: 2,
    hearing: 3,
    creativity: 4,
    longestSession: 5,
  },
  skills: { unlockedSkills: {} },
} as any;

beforeEach(() => {
  docs.clear();
  writes.length = 0;
  autoId = 0;
});

describe("report writes", () => {
  it("reads the player's document", async () => {
    docs.set("users/u1", { displayName: "Ola" });
    expect(await firebaseGetUserData("u1")).toEqual({ displayName: "Ola" });
  });

  it("files the report under the player's exerciseData, keyed by its date", async () => {
    const reportDate = new Date("2026-12-09T18:00:00.000Z");
    await firebaseSetUserExerciseRaprot(
      "u1",
      { reportDate, totalPoints: 40 } as any,
      "Alternate picking",
      0,
      TIME,
      "2026-12",
      null,
      { songId: "s1" },
    );

    expect(writes).toEqual([
      {
        op: "set",
        path: "users/u1/exerciseData/2026-12-09T18:00:00.000Z",
        data: expect.objectContaining({
          totalPoints: 40,
          exceriseTitle: "Alternate picking",
          seasonId: "2026-12",
          planId: null,
          songId: "s1",
          timeSumary: TIME,
        }),
        opts: undefined,
      },
    ]);
  });

  it("updates the stats and adds the session to the seasonal row", async () => {
    docs.set("users/u1", { displayName: "Ola", avatar: "a.png" });
    docs.set("seasons/2026-12/users/u1", {
      points: 100,
      sessionCount: 2,
      time: { technique: 1000, longestSession: 900_000 },
    });

    await firebaseUpdateUserStats("u1", STATS, TIME, 40, "2026-12", 7);

    const statsWrite = writes.find((w) => w.path === "users/u1");
    expect(statsWrite?.op).toBe("update");
    expect(statsWrite?.data).toMatchObject({
      "statistics.points": 900,
      "statistics.lvl": 4,
      skills: { unlockedSkills: {} },
    });
    expect(
      (statsWrite?.data["statistics.fame"] as FieldValue).isEqual(
        FieldValue.increment(7),
      ),
    ).toBe(true);

    const seasonWrite = writes.find(
      (w) => w.path === "seasons/2026-12/users/u1",
    );
    expect(seasonWrite).toMatchObject({
      op: "set",
      opts: { merge: true },
      data: {
        points: 140,
        sessionCount: 3,
        displayName: "Ola",
        avatar: "a.png",
        seasonId: "2026-12",
        time: { technique: 601_000, hearing: 120_000, longestSession: 900_000 },
      },
    });
  });

  it("leaves Fame alone when the session earned none", async () => {
    await firebaseUpdateUserStats("u1", STATS, TIME, 40, "2026-12");
    const statsWrite = writes.find((w) => w.path === "users/u1");
    expect(statsWrite?.data).not.toHaveProperty("statistics.fame");
  });

  it("writes the feed entry with the name from the player's document", async () => {
    docs.set("users/u1", {
      displayName: "Ola",
      avatar: "a.png",
      statistics: { lvl: 4 },
    });

    await firebaseAddLogReport(
      "u1",
      "2026-12-09T18:00:00.000Z",
      40,
      [],
      { isNewLevel: false, level: 4 },
      TIME,
      undefined,
    );

    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe("logs/auto-1");
    expect(writes[0].data).toMatchObject({
      uid: "u1",
      userName: "Ola",
      avatarUrl: "a.png",
      userAvatarFrame: 4,
      points: 40,
    });
  });

  it("writes no feed entry for a player without a document", async () => {
    await firebaseAddLogReport(
      "ghost",
      "2026-12-09T18:00:00.000Z",
      40,
      [],
      { isNewLevel: false, level: 1 },
      TIME,
      undefined,
    );
    expect(writes).toEqual([]);
  });
});

describe("buildSeasonalStatsRow", () => {
  it("opens an empty row for a player's first session of the season", () => {
    const row = buildSeasonalStatsRow(
      undefined,
      undefined,
      STATS,
      TIME,
      40,
      "2026-12",
    );
    expect(row).toMatchObject({
      points: 40,
      sessionCount: 1,
      displayName: "Unknown User",
      time: {
        technique: 600_000,
        hearing: 120_000,
        theory: 0,
        creativity: 0,
        longestSession: 720_000,
      },
    });
  });
});
