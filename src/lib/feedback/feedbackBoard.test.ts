import { FEEDBACK_THREADS_PER_DAY } from "feature/feedbackBoard/constants/feedbackBoard.constants";
import type { PlayerSession } from "lib/support/supporterAuth";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fake Firestore covering what creating and editing a thread touch: document
 * refs, a subcollection read in order, and transactions whose writes apply
 * immediately. Discord stays off (no bot token), so nothing here reaches the
 * network.
 */
const store = new Map<string, Record<string, any>>();

interface Ref {
  __path: string;
}

const snapshot = (path: string) => ({
  exists: store.has(path),
  data: () => store.get(path),
});

/** The documents directly under a collection path, in the order they were stored. */
const docsUnder = (path: string) =>
  [...store.entries()]
    .filter(
      ([key]) =>
        key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes("/"),
    )
    .map(([key, data]) => ({ id: key.split("/").at(-1), data: () => data }));

const docRef = (path: string): any => ({
  __path: path,
  id: path.split("/").at(-1),
  get: async () => snapshot(path),
  update: async (patch: Record<string, any>) =>
    store.set(path, { ...(store.get(path) ?? {}), ...patch }),
  collection: (name: string) => ({
    doc: (id: string) => docRef(`${path}/${name}/${id}`),
    orderBy: () => ({
      limit: () => ({
        get: async () => ({ docs: docsUnder(`${path}/${name}`) }),
      }),
    }),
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
  canEditFeedbackPost,
  createFeedbackThread,
  editFeedbackComment,
  editFeedbackThread,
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

describe("canEditFeedbackPost", () => {
  it("lets only the author change what they wrote on the site", () => {
    const post = { authorUid: "u1", source: "site" };
    expect(canEditFeedbackPost({ uid: "u1" }, post)).toBe(true);
    expect(canEditFeedbackPost({ uid: "u2" }, post)).toBe(false);
    // Threads filed before the field existed have no source: the site's own.
    expect(canEditFeedbackPost({ uid: "u1" }, { authorUid: "u1" })).toBe(true);
  });

  it("leaves Discord's posts and replies alone, the original lives there", () => {
    expect(
      canEditFeedbackPost(
        { uid: "u1" },
        { authorUid: "u1", source: "discord" },
      ),
    ).toBe(false);
    expect(canEditFeedbackPost({ uid: "u1" }, { authorUid: null })).toBe(false);
  });
});

describe("editFeedbackThread", () => {
  beforeEach(async () => {
    await createFeedbackThread(session(), input("Metronme drifts"));
  });

  it("saves the author's new title and text, trimmed, with the edit marked", async () => {
    const thread = await editFeedbackThread(session(), 1, {
      title: "  Metronome drifts  ",
      body: "  It drifts after a pause. Only on Windows.  ",
    });

    expect(store.get("feedbackThreads/1")).toMatchObject({
      title: "Metronome drifts",
      body: "It drifts after a pause. Only on Windows.",
      commentCount: 0,
    });
    expect(thread.title).toBe("Metronome drifts");
    expect(thread.editedAt).not.toBeNull();
    expect(thread.canEdit).toBe(true);
  });

  it("writes nothing when nothing changed", async () => {
    const thread = await editFeedbackThread(session(), 1, {
      title: "Metronme drifts",
      body: "It drifts after a pause.",
    });
    expect(store.get("feedbackThreads/1")).not.toHaveProperty("editedAt");
    expect(thread.editedAt).toBeNull();
  });

  it("refuses anybody but the author, the owner too", async () => {
    const edit = { title: "Hijacked", body: "Something else" };
    await expect(
      editFeedbackThread(session({ uid: "u2" }), 1, edit),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      editFeedbackThread(session({ uid: "boss", isOwner: true }), 1, edit),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(store.get("feedbackThreads/1")?.title).toBe("Metronme drifts");
  });

  it("refuses an empty title and a thread that isn't there", async () => {
    await expect(
      editFeedbackThread(session(), 1, { title: "  ", body: "Text" }),
    ).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(
      editFeedbackThread(session(), 9, { title: "Title", body: "Text" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("editFeedbackComment", () => {
  const comment = (id: string, data: Record<string, unknown>) =>
    store.set(`feedbackThreads/1/entries/${id}`, {
      type: "comment",
      body: "Happens on Chrome",
      authorUid: "u1",
      authorName: "Ola",
      source: "site",
      createdAt: { toDate: () => new Date("2026-12-06T12:00:00Z") },
      ...data,
    });

  beforeEach(async () => {
    await createFeedbackThread(session(), input());
  });

  it("saves the author's new text and marks it edited", async () => {
    comment("c1", {});
    const thread = await editFeedbackComment(
      session(),
      1,
      "c1",
      " Happens on Chrome and Firefox ",
    );

    expect(store.get("feedbackThreads/1/entries/c1")).toMatchObject({
      body: "Happens on Chrome and Firefox",
    });
    expect(thread.entries[0]).toMatchObject({
      id: "c1",
      body: "Happens on Chrome and Firefox",
      editedAt: expect.any(String),
    });
  });

  it("refuses somebody else's comment, a Discord reply and a status change", async () => {
    comment("theirs", { authorUid: "u2" });
    comment("discord", { authorUid: null, source: "discord" });
    comment("closed", { type: "closed", body: "" });

    await expect(
      editFeedbackComment(session(), 1, "theirs", "Mine now"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      editFeedbackComment(session(), 1, "discord", "Mine now"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      editFeedbackComment(session(), 1, "closed", "Mine now"),
    ).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(
      editFeedbackComment(session(), 1, "missing", "Mine now"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
