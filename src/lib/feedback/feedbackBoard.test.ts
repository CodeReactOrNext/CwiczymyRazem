import { FEEDBACK_THREADS_PER_DAY } from "feature/feedbackBoard/constants/feedbackBoard.constants";
import type { PlayerSession } from "lib/support/supporterAuth";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fake Firestore covering what creating a thread touches: document refs and
 * transactions whose writes apply immediately. Discord stays off (no bot
 * token), so nothing here reaches the network.
 */
const store = new Map<string, Record<string, any>>();

interface Ref {
  __path: string;
}

const snapshot = (path: string) => ({
  exists: store.has(path),
  data: () => store.get(path),
});

const docRef = (path: string): any => ({
  __path: path,
  id: path.split("/").at(-1),
  get: async () => snapshot(path),
  update: async (patch: Record<string, any>) =>
    store.set(path, { ...(store.get(path) ?? {}), ...patch }),
  collection: (name: string) => ({
    doc: (id: string) => docRef(`${path}/${name}/${id}`),
  }),
});

const collectionRef = (path: string) => ({
  doc: (id: string) => docRef(`${path}/${id}`),
});

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: {},
  firestore: {
    collection: (name: string) => collectionRef(name),
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: async (target: Ref) => snapshot(target.__path),
        set: (target: Ref, value: Record<string, any>) =>
          store.set(target.__path, value),
        update: (target: Ref, patch: Record<string, any>) =>
          store.set(target.__path, {
            ...(store.get(target.__path) ?? {}),
            ...patch,
          }),
      }),
  },
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: () => ({ toDate: () => new Date("2026-12-06T12:00:00Z") }),
    increment: (by: number) => ({ __increment: by }),
    arrayUnion: (...values: unknown[]) => ({ __union: values }),
    arrayRemove: (...values: unknown[]) => ({ __remove: values }),
  },
  Timestamp: { fromDate: (date: Date) => ({ toDate: () => date }) },
}));

const {
  canCloseThread,
  createFeedbackThread,
  FeedbackError,
  toSummary,
  toThreadNumber,
} = await import("./feedbackBoard");

const session = (overrides: Partial<PlayerSession> = {}): PlayerSession => ({
  uid: "u1",
  supportTotal: 0,
  displayName: "Ola",
  avatar: null,
  isOwner: false,
  isSupporter: false,
  ...overrides,
});

const input = (title = "Metronome drifts") => ({
  kind: "bug",
  title,
  body: "It drifts after a pause.",
  client: "Web · Chrome on Windows",
});

beforeEach(() => {
  store.clear();
});

describe("createFeedbackThread", () => {
  it("numbers threads one after another, starting at 1", async () => {
    expect(await createFeedbackThread(session(), input())).toEqual({
      number: 1,
    });
    expect(await createFeedbackThread(session(), input("Second"))).toEqual({
      number: 2,
    });

    expect(store.get("feedbackThreads/2")).toMatchObject({
      number: 2,
      title: "Second",
      kind: "bug",
      status: "open",
      authorUid: "u1",
      authorName: "Ola",
      client: "Web · Chrome on Windows",
      commentCount: 0,
      voteCount: 0,
    });
    expect(store.get("feedbackMeta/counter")).toEqual({ next: 3 });
  });

  it("trims what it stores and refuses an empty title or an unknown label", async () => {
    await createFeedbackThread(session(), {
      ...input("  Padded title  "),
      body: "  body  ",
    });
    expect(store.get("feedbackThreads/1")).toMatchObject({
      title: "Padded title",
      body: "body",
    });

    await expect(
      createFeedbackThread(session(), input("   ")),
    ).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(
      createFeedbackThread(session(), { ...input(), kind: "spam" }),
    ).rejects.toMatchObject({ code: "BAD_INPUT" });
  });

  it("stops a player at the daily limit, but not the owner", async () => {
    for (let index = 0; index < FEEDBACK_THREADS_PER_DAY; index++) {
      await createFeedbackThread(session(), input(`Thread ${index}`));
    }
    await expect(
      createFeedbackThread(session(), input("One too many")),
    ).rejects.toBeInstanceOf(FeedbackError);
    await expect(
      createFeedbackThread(session(), input("One too many")),
    ).rejects.toMatchObject({ code: "LIMIT" });

    const owner = session({ uid: "owner", isOwner: true });
    for (let index = 0; index <= FEEDBACK_THREADS_PER_DAY; index++) {
      await createFeedbackThread(owner, input(`Owner ${index}`));
    }
  });

  it("starts the count again on a new day", async () => {
    store.set("feedbackLimits/u1", {
      day: "1999-01-01",
      threads: FEEDBACK_THREADS_PER_DAY,
      comments: 3,
    });

    await createFeedbackThread(session(), input());

    expect(store.get("feedbackLimits/u1")).toMatchObject({
      threads: 1,
      comments: 0,
    });
  });
});

describe("canCloseThread", () => {
  const author = { uid: "u1", isOwner: false };
  const stranger = { uid: "u2", isOwner: false };
  const owner = { uid: "boss", isOwner: true };

  it("lets the author close their own open thread, nobody else but the owner", () => {
    const open = { authorUid: "u1", status: "open" };
    expect(canCloseThread(author, open)).toBe(true);
    expect(canCloseThread(stranger, open)).toBe(false);
    expect(canCloseThread(owner, open)).toBe(true);
  });

  it("keeps a thread the owner closed closed for its author", () => {
    const closedByOwner = {
      authorUid: "u1",
      status: "closed",
      closedByUid: "boss",
    };
    expect(canCloseThread(author, closedByOwner)).toBe(false);
    expect(canCloseThread(owner, closedByOwner)).toBe(true);

    const closedByAuthor = { ...closedByOwner, closedByUid: "u1" };
    expect(canCloseThread(author, closedByAuthor)).toBe(true);
  });
});

describe("toSummary", () => {
  it("never hands out who voted, only whether the reader did", () => {
    const data = {
      number: 7,
      title: "Loop a section",
      kind: "feedback",
      status: "open",
      authorUid: "u1",
      authorName: "Ola",
      voteCount: 2,
      voterUids: ["u1", "u9"],
    };

    const mine = toSummary(data, "u9");
    expect(mine.hasMyVote).toBe(true);
    expect(mine).not.toHaveProperty("voterUids");
    expect(toSummary(data, "u2").hasMyVote).toBe(false);
  });

  it("files an unknown label under feedback and drops a reason from an open thread", () => {
    const summary = toSummary(
      { number: 1, kind: "weird", status: "open", closeReason: "completed" },
      null,
    );
    expect(summary.kind).toBe("feedback");
    expect(summary.closeReason).toBeNull();
  });
});

describe("toThreadNumber", () => {
  it("takes positive whole numbers, as numbers or strings", () => {
    expect(toThreadNumber(12)).toBe(12);
    expect(toThreadNumber("12")).toBe(12);
  });

  it("refuses anything else", () => {
    for (const value of [0, -1, 1.5, "abc", null, undefined]) {
      expect(() => toThreadNumber(value)).toThrow(FeedbackError);
    }
  });
});
