import type { DailyExerciseEntry } from "feature/dailyExercise/types/dailyExercise.types";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Documents keyed by path, with the get/set/transaction calls the board makes. */
const store = new Map<string, Record<string, any>>();

const snapshot = (path: string) => ({
  exists: store.has(path),
  data: () => store.get(path),
});

const write = (path: string, data: Record<string, any>, merge: boolean) =>
  store.set(path, merge ? { ...(store.get(path) ?? {}), ...data } : { ...data });

function collectionRef(path: string): any {
  return {
    doc: (id: string) => {
      const docPath = `${path}/${id}`;
      return {
        path: docPath,
        get: async () => snapshot(docPath),
        collection: (name: string) => collectionRef(`${docPath}/${name}`),
      };
    },
  };
}

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    collection: (name: string) => collectionRef(name),
    runTransaction: async (fn: (t: any) => Promise<unknown>) =>
      fn({
        get: async (ref: any) => snapshot(ref.path),
        set: (ref: any, data: Record<string, any>, options?: { merge?: boolean }) =>
          write(ref.path, data, !!options?.merge),
      }),
  },
}));

const { bankDailyRun, pinDailyExercise, readDailyRun } = await import("./dailyBoard");
const { DAILY_EXERCISE_POOL, getDailyExercise } = await import(
  "feature/dailyExercise/utils/dailyExercise"
);

const DAY = "2026-11-28";
const BOARD = `dailyExerciseLeaderboards/${DAY}`;
const DURING_DAY = new Date(`${DAY}T09:54:00Z`);
const draw = getDailyExercise(DAY)!.id;
/** The exercise the day had before a deploy reshuffled the draw. */
const earlier = DAILY_EXERCISE_POOL.find((exercise) => exercise.id !== draw)!.id;

const entry = (userId: string, score: number): DailyExerciseEntry => ({
  userId,
  displayName: userId,
  avatar: "",
  lvl: 1,
  score,
  accuracy: 98,
  bpm: 150,
  updatedAt: 1,
});

const entryOf = (userId: string) => store.get(`${BOARD}/entries/${userId}`);

beforeEach(() => store.clear());

describe("pinDailyExercise", () => {
  it("writes the day's draw onto an open board the first time it is asked", async () => {
    expect(await pinDailyExercise(DAY, DURING_DAY)).toBe(draw);
    expect(store.get(BOARD)).toEqual({ exerciseId: draw });
  });

  it("keeps what the board says once written, wherever the draw has moved since", async () => {
    store.set(BOARD, { exerciseId: earlier });

    expect(await pinDailyExercise(DAY, DURING_DAY)).toBe(earlier);
    expect(store.get(BOARD)).toEqual({ exerciseId: earlier });
  });

  it("does not write a day that has not started, or one long closed", async () => {
    expect(await pinDailyExercise(DAY, new Date("2026-11-27T23:00:00Z"))).toBeNull();
    expect(await pinDailyExercise(DAY, new Date("2026-12-05T12:00:00Z"))).toBeNull();
    expect(store.has(BOARD)).toBe(false);
  });
});

describe("bankDailyRun", () => {
  it("writes the exercise onto the board with its first run", async () => {
    expect(await bankDailyRun(DAY, draw, entry("cookie", 1000))).toBe(true);
    expect(store.get(BOARD)).toEqual({ exerciseId: draw });
    expect(entryOf("cookie")).toMatchObject({ score: 1000 });
  });

  it("turns away a run of the new draw on a board written for another exercise", async () => {
    // 2026-11-28: Cookie banked the morning's exercise, then a deploy moved the
    // draw — a run of the new one must not land on the same board.
    store.set(BOARD, { exerciseId: earlier });
    await bankDailyRun(DAY, earlier, entry("cookie", 260_177));

    await expect(bankDailyRun(DAY, draw, entry("apoth", 330_618))).rejects.toMatchObject({ reason: "NOT_DAILY" });
    expect(entryOf("apoth")).toBeUndefined();
    expect(store.get(BOARD)).toEqual({ exerciseId: earlier });
  });

  it("still takes runs of the board's exercise after the draw has moved", async () => {
    store.set(BOARD, { exerciseId: earlier });

    expect(await bankDailyRun(DAY, earlier, entry("apoth", 330_618))).toBe(true);
    expect(entryOf("apoth")).toMatchObject({ score: 330_618 });
  });

  it("turns away a run of anything but the draw on a board nobody has written yet", async () => {
    await expect(bankDailyRun(DAY, earlier, entry("cookie", 1000))).rejects.toMatchObject({ reason: "NOT_DAILY" });
    expect(store.has(BOARD)).toBe(false);
  });

  it("keeps only the player's best run", async () => {
    await bankDailyRun(DAY, draw, entry("cookie", 1000));

    expect(await bankDailyRun(DAY, draw, entry("cookie", 900))).toBe(false);
    expect(entryOf("cookie")).toMatchObject({ score: 1000 });
  });

  it("keeps how the best run was played beside its entry, and opens it", async () => {
    const run = { streak: 12, onTimePct: 90, timing: { 1: 0, 2: 1, 3: 9 }, notes: "0,12;0,x" };
    await bankDailyRun(DAY, draw, entry("cookie", 1000), run);

    expect(entryOf("cookie")).toMatchObject({ score: 1000, hasRun: true });
    expect(entryOf("cookie")).not.toHaveProperty("notes");
    expect(await readDailyRun(DAY, "cookie")).toEqual({ ...run, score: 1000, accuracy: 98, bpm: 150, updatedAt: 1 });
    expect(await readDailyRun(DAY, "apoth")).toBeNull();
  });

  it("leaves the kept run alone when a worse one comes in", async () => {
    const run = { streak: 12, onTimePct: 90, timing: null, notes: "0,12" };
    await bankDailyRun(DAY, draw, entry("cookie", 1000), run);
    await bankDailyRun(DAY, draw, entry("cookie", 900), { ...run, streak: 3 });

    expect(await readDailyRun(DAY, "cookie")).toMatchObject({ streak: 12, score: 1000 });
  });

  it("offers no run to open when the new best came without one", async () => {
    await bankDailyRun(DAY, draw, entry("cookie", 1000), { streak: 1, onTimePct: null, timing: null, notes: "" });
    await bankDailyRun(DAY, draw, entry("cookie", 2000));

    expect(entryOf("cookie")).not.toHaveProperty("hasRun");
  });

  it("takes no more runs once the board is settled", async () => {
    store.set(BOARD, { exerciseId: draw, settled: true });

    await expect(bankDailyRun(DAY, draw, entry("cookie", 1000))).rejects.toMatchObject({ reason: "BOARD_CLOSED" });
    expect(entryOf("cookie")).toBeUndefined();
  });
});
