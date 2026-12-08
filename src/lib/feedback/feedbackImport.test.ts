import type * as FeedbackDiscord from "lib/feedback/feedbackDiscord";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * importDiscordFeedbackPosts against a fake Firestore (documents, equality and
 * `in` queries, transactions) and a fake Discord: the posts it lists and the
 * links it leaves on them.
 */
const store = new Map<string, Record<string, any>>();

interface Ref {
  __path: string;
}
interface Query {
  __query: { field: string; op: "==" | "in"; value: any };
}

const snapshot = (path: string) => ({
  exists: store.has(path),
  data: () => store.get(path),
});

const runQuery = ({ __query: { field, op, value } }: Query) => {
  const docs = [...store.entries()]
    .filter(
      ([path, data]) =>
        path.startsWith("feedbackThreads/") &&
        path.split("/").length === 2 &&
        (op === "==" ? data[field] === value : value.includes(data[field])),
    )
    .map(([, data]) => ({ data: () => data }));
  return { empty: docs.length === 0, docs };
};

const query = (field: string, op: "==" | "in", value: any): any => ({
  __query: { field, op, value },
  limit: () => query(field, op, value),
  get: async () => runQuery(query(field, op, value)),
});

const docRef = (path: string): any => ({ __path: path });

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: {},
  firestore: {
    collection: (name: string) => ({
      doc: (id: string) => docRef(`${name}/${id}`),
      where: (field: string, op: "==" | "in", value: any) =>
        query(field, op, value),
    }),
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: async (target: Ref | Query) =>
          "__query" in target ? runQuery(target) : snapshot(target.__path),
        set: (target: Ref, value: Record<string, any>) =>
          store.set(target.__path, value),
      }),
  },
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => ({}) },
  Timestamp: { fromDate: (date: Date) => ({ toDate: () => date }) },
}));

const listed = vi.fn();
const linked = vi.fn();

vi.mock("lib/feedback/feedbackDiscord", async (original) => ({
  ...(await original<typeof FeedbackDiscord>()),
  listDiscordFeedbackPosts: () => listed(),
  readDiscordFeedbackPost: async (post: any, kind: string) => ({
    threadId: post.id,
    guildId: "g",
    kind,
    title: post.name,
    body: `Body of ${post.name}`,
    authorName: "Ola",
    authorAvatar: null,
    createdAt: new Date("2026-12-08T10:00:00Z"),
    byBot: post.byBot ?? false,
  }),
  linkImportedFeedbackPost: (...args: unknown[]) => linked(...args),
}));

const { importDiscordFeedbackPosts } = await import("./feedbackBoard");

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  post: { id, guild_id: "g", name: `Post ${id}`, ...extra },
  kind: "bug",
});

beforeEach(() => {
  store.clear();
  listed.mockReset();
  linked.mockReset();
});

describe("importDiscordFeedbackPosts", () => {
  it("files new Discord posts as threads and links them back", async () => {
    store.set("feedbackMeta/counter", { next: 7 });
    listed.mockResolvedValue([post("a"), post("b")]);

    expect(await importDiscordFeedbackPosts()).toEqual({
      imported: [7, 8],
      waiting: 0,
    });
    expect(store.get("feedbackThreads/7")).toMatchObject({
      number: 7,
      title: "Post a",
      body: "Body of Post a",
      kind: "bug",
      status: "open",
      authorUid: null,
      authorName: "Ola",
      source: "discord",
      discordThreadId: "a",
      discordGuildId: "g",
    });
    expect(linked).toHaveBeenCalledWith(
      { threadId: "b", guildId: "g" },
      { number: 8, title: "Post b" },
    );
  });

  it("never files a post twice, nor a bot's", async () => {
    store.set("feedbackThreads/1", { number: 1, discordThreadId: "a" });
    store.set("feedbackMeta/counter", { next: 2 });
    listed.mockResolvedValue([post("a"), post("b", { byBot: true })]);

    expect(await importDiscordFeedbackPosts()).toEqual({
      imported: [],
      waiting: 0,
    });
    expect(store.has("feedbackThreads/2")).toBe(false);
    expect(linked).not.toHaveBeenCalled();
  });

  it("takes ten a run and leaves the rest for the next", async () => {
    listed.mockResolvedValue(
      Array.from({ length: 12 }, (_, index) => post(`p${index}`)),
    );

    const first = await importDiscordFeedbackPosts();
    expect(first.imported).toHaveLength(10);
    expect(first.waiting).toBe(2);

    const second = await importDiscordFeedbackPosts();
    expect(second).toEqual({ imported: [11, 12], waiting: 0 });
  });

  it("does nothing while Discord is off", async () => {
    listed.mockResolvedValue(null);
    expect(await importDiscordFeedbackPosts()).toEqual({
      imported: [],
      waiting: 0,
    });
  });
});
