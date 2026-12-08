import { FEEDBACK_DONE_REWARD_TOKENS } from "feature/feedbackBoard/constants/feedbackBoard.constants";
import type * as FeedbackDiscord from "lib/feedback/feedbackDiscord";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * syncDiscordFeedback against a fake Firestore (documents, equality and `in`
 * queries, transactions, notifications) and a fake Discord: the posts it lists,
 * what each post says now, and the links it leaves or takes off.
 */
const store = new Map<string, Record<string, any>>();
let autoId = 0;

interface Ref {
  __path: string;
}
interface Query {
  __query: { field: string; op: "==" | "in"; value: any };
}

const snapshot = (path: string) => ({
  id: path.split("/").at(-1),
  exists: store.has(path),
  data: () => store.get(path),
});

/** Applies a write the way Firestore would: dotted paths aside, increments add up. */
const merge = (base: Record<string, any>, patch: Record<string, any>) => {
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === "object" && "__increment" in value) {
      out[key] = (Number(out[key]) || 0) + value.__increment;
    } else if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      !("toDate" in value)
    ) {
      out[key] = merge(out[key] ?? {}, value);
    } else {
      out[key] = value;
    }
  }
  return out;
};

const write = (path: string, value: Record<string, any>, mergeIt = false) =>
  store.set(path, mergeIt ? merge(store.get(path) ?? {}, value) : value);

const runQuery = ({ __query: { field, op, value } }: Query) => {
  const docs = [...store.entries()]
    .filter(
      ([path, data]) =>
        path.startsWith("feedbackThreads/") &&
        path.split("/").length === 2 &&
        (op === "==" ? data[field] === value : value.includes(data[field])),
    )
    .map(([path]) => snapshot(path));
  return { empty: docs.length === 0, docs };
};

const query = (field: string, op: "==" | "in", value: any): any => ({
  __query: { field, op, value },
  limit: () => query(field, op, value),
  get: async () => runQuery(query(field, op, value)),
});

// Collections and documents nest inside each other, so one of the two has to
// name the other before it is declared.
function collectionRef(path: string): any {
  return {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    doc: (id?: string) => docRef(`${path}/${id ?? `auto${++autoId}`}`),
    where: (field: string, op: "==" | "in", value: any) =>
      query(field, op, value),
    add: async (value: Record<string, any>) =>
      write(`${path}/auto${++autoId}`, value),
  };
}

function docRef(path: string): any {
  return {
    __path: path,
    id: path.split("/").at(-1),
    get: async () => snapshot(path),
    update: async (patch: Record<string, any>) => write(path, patch, true),
    collection: (name: string) => collectionRef(`${path}/${name}`),
  };
}

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: {},
  firestore: {
    collection: (name: string) => collectionRef(name),
    getAll: async (...refs: Ref[]) => refs.map((ref) => snapshot(ref.__path)),
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: async (target: Ref | Query) =>
          "__query" in target ? runQuery(target) : snapshot(target.__path),
        set: (
          target: Ref,
          value: Record<string, any>,
          options?: { merge?: boolean },
        ) => write(target.__path, value, options?.merge),
        update: (target: Ref, patch: Record<string, any>) =>
          write(target.__path, patch, true),
      }),
  },
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: () => ({ toDate: () => new Date("2026-12-08T12:00:00Z") }),
    increment: (by: number) => ({ __increment: by }),
  },
  Timestamp: { fromDate: (date: Date) => ({ toDate: () => date }) },
}));

const context = { guildId: "g", botId: "bot", forumTags: new Map() };
const listed = vi.fn();
const states = new Map<string, FeedbackDiscord.DiscordPostState>();
const linked = vi.fn();
const unlinked = vi.fn();

vi.mock("lib/feedback/feedbackDiscord", async (original) => ({
  ...(await original<typeof FeedbackDiscord>()),
  isFeedbackDiscordConfigured: () => true,
  readFeedbackDiscordContext: async () => context,
  listDiscordFeedbackPosts: () => listed(),
  readDiscordFeedbackPost: async (post: any, kind: string) => ({
    post: {
      threadId: post.id,
      guildId: "g",
      kind,
      title: post.name,
      body: `Body of ${post.name}`,
      authorName: "Ola",
      authorAvatar: null,
      createdAt: new Date("2026-12-08T10:00:00Z"),
      byBot: post.byBot ?? false,
    },
    likers: [{ id: "d1", name: "Cookie", avatar: null }],
  }),
  readDiscordPostState: async ({ threadId }: { threadId: string }) =>
    states.get(threadId) ?? null,
  readFeedbackReplies: async () => null,
  linkImportedFeedbackPost: async (...args: unknown[]) => {
    linked(...args);
    return "link-message";
  },
  removeFeedbackLink: async (...args: unknown[]) => unlinked(...args),
}));

const { syncDiscordFeedback, earnsDoneReward } =
  await import("./feedbackBoard");

const post = (
  id: string,
  closeReason: string | null = null,
  extra: Record<string, unknown> = {},
) => ({
  post: { id, guild_id: "g", name: `Post ${id}`, ...extra },
  kind: "bug",
  closeReason,
});

const at = (time: string) => ({ toDate: () => new Date(time) });

/** A thread the site opened, mirrored to Discord post `threadId`. */
const siteThread = (number: number, threadId: string, extra = {}) =>
  store.set(`feedbackThreads/${number}`, {
    number,
    title: `Thread ${number}`,
    body: "From the site",
    status: "open",
    authorUid: "author",
    authorName: "Ola",
    discordThreadId: threadId,
    discordGuildId: "g",
    discordSyncedAt: Date.now(),
    createdAt: at("2026-12-09T10:00:00Z"),
    ...extra,
  });

const notifications = () =>
  [...store.entries()]
    .filter(([path]) => path.startsWith("notifications/"))
    .map(([, data]) => data);

beforeEach(() => {
  store.clear();
  states.clear();
  listed.mockReset();
  linked.mockReset();
  unlinked.mockReset();
  listed.mockResolvedValue([]);
});

describe("syncDiscordFeedback — importing", () => {
  it("files new Discord posts as threads, links the open ones back", async () => {
    store.set("feedbackMeta/counter", { next: 7 });
    listed.mockResolvedValue([post("a"), post("b")]);

    const done = await syncDiscordFeedback();

    expect(done.imported).toEqual([7, 8]);
    expect(store.get("feedbackThreads/7")).toMatchObject({
      number: 7,
      title: "Post a",
      body: "Body of Post a",
      status: "open",
      authorUid: null,
      source: "discord",
      discordThreadId: "a",
      discordLikeCount: 1,
      discordLinkMessageId: "link-message",
    });
    expect(linked).toHaveBeenCalledWith({ threadId: "b", guildId: "g" }, 8);
  });

  it("leaves a post its tags already closed off the board", async () => {
    listed.mockResolvedValue([
      post("a", "completed"),
      post("b", "not_planned"),
    ]);

    const done = await syncDiscordFeedback();

    expect(done.imported).toEqual([]);
    expect(store.has("feedbackThreads/1")).toBe(false);
    expect(linked).not.toHaveBeenCalled();
  });

  it("never files a post twice, nor a bot's", async () => {
    siteThread(1, "a");
    store.set("feedbackMeta/counter", { next: 2 });
    listed.mockResolvedValue([post("a"), post("b", null, { byBot: true })]);

    const done = await syncDiscordFeedback();

    expect(done.imported).toEqual([]);
    expect(store.has("feedbackThreads/2")).toBe(false);
  });

  it("takes ten a run and leaves the rest for the next", async () => {
    listed.mockResolvedValue(
      Array.from({ length: 12 }, (_, index) => post(`p${index}`)),
    );

    const first = await syncDiscordFeedback();
    expect(first.imported).toHaveLength(10);
    expect(first.waiting).toBe(2);

    const second = await syncDiscordFeedback();
    expect(second.imported).toEqual([11, 12]);
  });
});

describe("syncDiscordFeedback — refreshing", () => {
  it("keeps the likers and fills in a body filed without one", async () => {
    siteThread(3, "t3", { source: "discord", body: "Posted on Discord." });
    states.set("t3", {
      closeReason: null,
      body: "The real text",
      likers: [
        { id: "d1", name: "Cookie", avatar: null },
        { id: "d2", name: "Boris", avatar: null },
      ],
    });

    const done = await syncDiscordFeedback();

    expect(done.refreshed).toBe(1);
    expect(store.get("feedbackThreads/3")).toMatchObject({
      body: "The real text",
      discordLikeCount: 2,
      status: "open",
    });
  });

  it("closes a thread tagged Done, pays its author once and tells them", async () => {
    siteThread(4, "t4", { discordLinkMessageId: "m4" });
    states.set("t4", { closeReason: "completed", body: null, likers: [] });

    const done = await syncDiscordFeedback();

    expect(done.closed).toEqual([4]);
    expect(store.get("feedbackThreads/4")).toMatchObject({
      status: "closed",
      closeReason: "completed",
      doneRewardPaid: true,
    });
    expect(store.get("users/author")).toEqual({
      supporterTokens: { granted: FEEDBACK_DONE_REWARD_TOKENS },
    });
    expect(notifications()).toEqual([
      expect.objectContaining({
        userId: "author",
        type: "feedback_closed",
        closeReason: "completed",
        tokensAwarded: FEEDBACK_DONE_REWARD_TOKENS,
      }),
    ]);
    expect(unlinked).toHaveBeenCalledWith(
      { threadId: "t4", guildId: "g" },
      context,
      "m4",
    );

    // Reopened and tagged Done again: closed again, but not paid again.
    write("feedbackThreads/4", { status: "open" }, true);
    await syncDiscordFeedback();
    expect(store.get("users/author")?.supporterTokens.granted).toBe(
      FEEDBACK_DONE_REWARD_TOKENS,
    );
  });

  it("closes a thread tagged Rejected without paying", async () => {
    siteThread(5, "t5");
    states.set("t5", { closeReason: "not_planned", body: null, likers: [] });

    await syncDiscordFeedback();

    expect(store.get("feedbackThreads/5")?.status).toBe("closed");
    expect(store.has("users/author")).toBe(false);
  });
});

describe("earnsDoneReward", () => {
  const data = { authorUid: "author", createdAt: at("2026-12-09T10:00:00Z") };

  it("pays for a completed thread somebody else closed", () => {
    expect(earnsDoneReward(data, "completed", "owner")).toBe(true);
    expect(earnsDoneReward(data, "completed", null)).toBe(true);
  });

  it("never for closing your own, another reason, a second time or nobody to pay", () => {
    expect(earnsDoneReward(data, "completed", "author")).toBe(false);
    expect(earnsDoneReward(data, "not_planned", "owner")).toBe(false);
    expect(
      earnsDoneReward({ ...data, doneRewardPaid: true }, "completed", "owner"),
    ).toBe(false);
    expect(earnsDoneReward({ authorUid: null }, "completed", "owner")).toBe(
      false,
    );
  });

  it("never for a thread opened before the reward shipped", () => {
    expect(
      earnsDoneReward(
        { ...data, createdAt: at("2026-12-07T20:10:00Z") },
        "completed",
        "owner",
      ),
    ).toBe(false);
  });
});
