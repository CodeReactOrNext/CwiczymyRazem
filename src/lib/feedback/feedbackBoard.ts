import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_CLIENT_MAX,
  FEEDBACK_COMMENT_MAX,
  FEEDBACK_COMMENTS_PER_DAY,
  FEEDBACK_DONE_REWARD_SINCE,
  FEEDBACK_DONE_REWARD_TOKENS,
  FEEDBACK_THREADS_PER_DAY,
  FEEDBACK_TITLE_MAX,
} from "feature/feedbackBoard/constants/feedbackBoard.constants";
import type {
  FeedbackAuthor,
  FeedbackBoard,
  FeedbackCloseReason,
  FeedbackEntry,
  FeedbackEntryType,
  FeedbackErrorCode,
  FeedbackKind,
  FeedbackLiker,
  FeedbackStatus,
  FeedbackThread,
  FeedbackThreadSummary,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import {
  FEEDBACK_CLOSE_REASONS,
  FEEDBACK_KINDS,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { byPopularity } from "feature/feedbackBoard/utils/feedbackPopularity";
import type {
  DocumentData,
  DocumentReference,
  Transaction,
} from "firebase-admin/firestore";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { lastDiscordError } from "lib/discord/discordBot";
import {
  deleteFeedbackMessage,
  deleteFeedbackPost,
  DISCORD_EMPTY_BODY,
  editFeedbackMessage,
  editFeedbackPost,
  type FeedbackDiscordContext,
  type FeedbackDiscordLiker,
  type FeedbackDiscordThread,
  feedbackDiscordUrl,
  type FeedbackPostInput,
  isFeedbackDiscordConfigured,
  linkImportedFeedbackPost,
  listDiscordFeedbackPosts,
  openFeedbackPost,
  postFeedbackComment,
  postFeedbackStatus,
  readDiscordFeedbackPost,
  readDiscordPostState,
  readFeedbackDiscordContext,
  readFeedbackReplies,
  removeFeedbackLink,
  retagFeedbackPost,
} from "lib/feedback/feedbackDiscord";
import type { PlayerSession } from "lib/support/supporterAuth";
import { userRef } from "lib/support/tokenWallet";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * The feedback board on the server: Admin SDK only, the client never writes
 * these collections (firestore.rules shuts them).
 *
 *   feedbackThreads/{number}            one thread, its number is its id
 *   feedbackThreads/{number}/entries/*  comments and status changes, in order
 *   feedbackMeta/counter                the next thread number
 *   feedbackLimits/{uid}                what a player has posted today
 *
 * Discord is a mirror, never the source: the thread is saved first and the bot
 * is asked afterwards, so a Discord outage costs a post there, not the report.
 */

export class FeedbackError extends Error {
  constructor(readonly code: FeedbackErrorCode) {
    super(code);
    this.name = "FeedbackError";
  }
}

const THREADS = "feedbackThreads";
const ENTRIES = "entries";

/**
 * Far more than the board will hold for a long while. Listed by status with no
 * ordering in the query, so it needs no composite index; sorted in memory.
 */
const LIST_LIMIT = 300;
const ENTRIES_LIMIT = 500;

/** How often a thread being read asks Discord for new replies. */
const DISCORD_SYNC_MS = 60_000;

/** Posts opened on Discord taken onto the board per run; the rest wait for the next. */
const IMPORT_PER_RUN = 10;

/** Open threads whose Discord post is read again per run, longest-unread first. */
const REFRESH_PER_RUN = 20;

/** Site +1s shown by name on a thread; the count covers the rest. */
const LIKERS_SHOWN = 30;

/** Who a change made on Discord is credited to on the site. */
const DISCORD_ACTOR: FeedbackAuthor = {
  uid: null,
  name: "Riff Quest",
  avatar: null,
  isOwner: true,
};

/** Firestore's cap on the values of an `in` query. */
const IN_QUERY_MAX = 30;

const threadRef = (number: number): DocumentReference =>
  firestore.collection(THREADS).doc(String(number));

const entriesRef = (number: number) => threadRef(number).collection(ENTRIES);

const counterRef = (): DocumentReference =>
  firestore.collection("feedbackMeta").doc("counter");

const limitRef = (uid: string): DocumentReference =>
  firestore.collection("feedbackLimits").doc(uid);

const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const iso = (value: unknown): string => {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.();
  return (date ?? new Date(0)).toISOString();
};

const isKind = (value: unknown): value is FeedbackKind =>
  FEEDBACK_KINDS.includes(value as FeedbackKind);

const isCloseReason = (value: unknown): value is FeedbackCloseReason =>
  FEEDBACK_CLOSE_REASONS.includes(value as FeedbackCloseReason);

const ENTRY_TYPES: FeedbackEntryType[] = [
  "comment",
  "closed",
  "reopened",
  "relabeled",
];

/** A required piece of text: trimmed, not empty, not past its limit. */
const requireText = (value: unknown, max: number): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max) throw new FeedbackError("BAD_INPUT");
  return text;
};

/** The thread number from a request, or BAD_INPUT. */
export const toThreadNumber = (value: unknown): number => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new FeedbackError("BAD_INPUT");
  }
  return number;
};

const authorOf = (data: DocumentData): FeedbackAuthor => ({
  uid: typeof data.authorUid === "string" ? data.authorUid : null,
  name: data.authorName ?? "Player",
  avatar: data.authorAvatar ?? null,
  isOwner: Boolean(data.authorIsOwner),
});

const sessionAuthor = (session: PlayerSession): FeedbackAuthor => ({
  uid: session.uid,
  name: session.displayName,
  avatar: session.avatar,
  isOwner: session.isOwner,
});

/** The author fields as they are stored on a thread or an entry. */
const authorFields = (author: FeedbackAuthor) => ({
  authorUid: author.uid,
  authorName: author.name,
  authorAvatar: author.avatar,
  authorIsOwner: author.isOwner,
});

export const toSummary = (
  data: DocumentData,
  viewerUid: string | null,
): FeedbackThreadSummary => {
  const status: FeedbackStatus = data.status === "closed" ? "closed" : "open";
  return {
    number: num(data.number),
    title: data.title ?? "",
    kind: isKind(data.kind) ? data.kind : "feedback",
    status,
    closeReason:
      status === "closed" && isCloseReason(data.closeReason)
        ? data.closeReason
        : null,
    author: authorOf(data),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt ?? data.createdAt),
    commentCount: num(data.commentCount),
    voteCount: num(data.voteCount),
    discordLikeCount: num(data.discordLikeCount),
    hasMyVote:
      !!viewerUid &&
      Array.isArray(data.voterUids) &&
      data.voterUids.includes(viewerUid),
  };
};

export const toEntry = (id: string, data: DocumentData): FeedbackEntry => ({
  id,
  type: ENTRY_TYPES.includes(data.type) ? data.type : "comment",
  body: data.body ?? "",
  author: authorOf(data),
  source: data.source === "discord" ? "discord" : "site",
  createdAt: iso(data.createdAt),
  ...(isCloseReason(data.closeReason) ? { closeReason: data.closeReason } : {}),
  ...(isKind(data.kind) ? { kind: data.kind } : {}),
  ...(data.editedAt ? { editedAt: iso(data.editedAt) } : {}),
});

const discordOf = (data: DocumentData): FeedbackDiscordThread | null =>
  typeof data.discordThreadId === "string" &&
  typeof data.discordGuildId === "string"
    ? { threadId: data.discordThreadId, guildId: data.discordGuildId }
    : null;

/**
 * Its author closes and reopens a thread, the owner any thread — except that a
 * thread the owner closed stays closed until the owner reopens it.
 */
export const canCloseThread = (
  viewer: { uid: string; isOwner: boolean },
  data: DocumentData,
): boolean => {
  if (viewer.isOwner) return true;
  if (data.authorUid !== viewer.uid) return false;
  return data.status !== "closed" || data.closedByUid === viewer.uid;
};

/**
 * Only its author changes what somebody wrote, and only what was written on
 * the site: a post or reply from Discord has its original there, which the
 * bot cannot edit. The owner moderates by deleting, never by rewording.
 */
export const canEditFeedbackPost = (
  viewer: { uid: string },
  data: DocumentData,
): boolean =>
  data.source !== "discord" &&
  typeof data.authorUid === "string" &&
  data.authorUid === viewer.uid;

/**
 * Whether closing a thread pays its author: closed as completed, an account to
 * pay, opened since the reward shipped, not paid for before, and not the
 * author closing their own.
 */
export const earnsDoneReward = (
  data: DocumentData,
  closeReason: FeedbackCloseReason | null,
  closerUid: string | null,
): boolean =>
  closeReason === "completed" &&
  typeof data.authorUid === "string" &&
  !!data.authorUid &&
  data.authorUid !== closerUid &&
  !data.doneRewardPaid &&
  Date.parse(iso(data.createdAt)) >= FEEDBACK_DONE_REWARD_SINCE;

/**
 * Queues the reward inside the closing transaction: the tokens on the author's
 * wallet (as a grant — see supporterTokens) and the mark that stops a reopen
 * and a second close from paying twice.
 */
const payDoneReward = (
  tx: Transaction,
  number: number,
  authorUid: string,
): void => {
  tx.set(
    userRef(authorUid),
    {
      supporterTokens: {
        granted: FieldValue.increment(FEEDBACK_DONE_REWARD_TOKENS),
      },
    },
    { merge: true },
  );
  tx.update(threadRef(number), { doneRewardPaid: true });
};

/** The UTC day a limit counts against. */
const dayKey = (now: Date = new Date()): string =>
  now.toISOString().slice(0, 10);

/**
 * Reads today's count inside a transaction and hands back the write that spends
 * one more — transactions read everything before they write anything.
 * The owner has no limit.
 */
const spendDaily = async (
  tx: Transaction,
  session: PlayerSession,
  what: "threads" | "comments",
  cap: number,
): Promise<() => void> => {
  if (session.isOwner) return () => undefined;

  const ref = limitRef(session.uid);
  const data = (await tx.get(ref)).data() ?? {};
  const today = dayKey();
  const sameDay = data.day === today;
  const used = sameDay ? num(data[what]) : 0;
  if (used >= cap) throw new FeedbackError("LIMIT");

  return () =>
    tx.set(ref, {
      day: today,
      threads: sameDay ? num(data.threads) : 0,
      comments: sameDay ? num(data.comments) : 0,
      [what]: used + 1,
    });
};

type FeedbackNotice =
  | { type: "feedback_reply"; snippet: string }
  | {
      type: "feedback_closed";
      closeReason: FeedbackCloseReason;
      /** Support tokens the close paid the author, when it paid any. */
      tokens?: number;
    };

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * Tells a thread's author something happened in it. Never the person who did
 * it, nor `skipUid` — whoever is reading the thread right now.
 */
const notifyAuthor = async (
  data: DocumentData,
  number: number,
  actor: FeedbackAuthor,
  notice: FeedbackNotice,
  skipUid?: string,
): Promise<void> => {
  const recipient = data.authorUid;
  if (typeof recipient !== "string" || !recipient) return;
  if (recipient === actor.uid || recipient === skipUid) return;

  try {
    await firestore.collection("notifications").add({
      userId: recipient,
      type: notice.type,
      ...(actor.uid ? { senderId: actor.uid } : {}),
      senderName: actor.name,
      senderAvatarUrl: actor.avatar ?? null,
      feedbackNumber: number,
      feedbackTitle: clip(String(data.title ?? ""), 120),
      ...(notice.type === "feedback_reply"
        ? { messageSnippet: clip(notice.snippet.replace(/\s+/g, " "), 140) }
        : {
            closeReason: notice.closeReason,
            ...(notice.tokens ? { tokensAwarded: notice.tokens } : {}),
          }),
      isRead: false,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("[feedback] notification failed", error);
  }
};

const postInput = (number: number, data: DocumentData): FeedbackPostInput => ({
  number,
  title: data.title ?? "",
  body: data.body ?? "",
  kind: isKind(data.kind) ? data.kind : "feedback",
  client: data.client ?? null,
  author: authorOf(data),
});

/**
 * Opens the thread's Discord post and stores where it is — or, when Discord
 * says no, why, where an admin reading the document will see it.
 */
const attachDiscordPost = async (
  number: number,
  input: FeedbackPostInput,
): Promise<FeedbackDiscordThread | null> => {
  if (!isFeedbackDiscordConfigured()) return null;
  const discord = await openFeedbackPost(input);
  await threadRef(number).update(
    discord
      ? {
          discordThreadId: discord.threadId,
          discordGuildId: discord.guildId,
          discordError: null,
        }
      : { discordError: lastDiscordError() ?? "Discord refused the post" },
  );
  return discord;
};

export async function readFeedbackBoard(
  viewerUid: string,
  status: FeedbackStatus,
): Promise<FeedbackBoard> {
  const threads = firestore.collection(THREADS);
  const [snap, open, closed] = await Promise.all([
    threads.where("status", "==", status).limit(LIST_LIMIT).get(),
    threads.where("status", "==", "open").count().get(),
    threads.where("status", "==", "closed").count().get(),
  ]);

  return {
    threads: snap.docs
      .map((doc: { data: () => DocumentData }) =>
        toSummary(doc.data(), viewerUid),
      )
      .sort(byPopularity),
    counts: { open: open.data().count, closed: closed.data().count },
  };
}

/**
 * Brings the replies written on Discord onto the site. Asked at most once a
 * minute per thread, by whoever opens it: no gateway, no cron, and a thread
 * nobody reads costs nothing. Each reply is stored under its Discord id, so
 * reading it twice writes the same comment twice rather than two comments.
 */
const syncDiscordReplies = async (
  number: number,
  data: DocumentData,
  viewerUid: string,
): Promise<number> => {
  const discord = discordOf(data);
  if (!discord || !isFeedbackDiscordConfigured()) return 0;
  if (Date.now() - num(data.discordSyncedAt) < DISCORD_SYNC_MS) return 0;

  try {
    // Claim the slot first, so a burst of readers asks Discord once.
    const claimed = await firestore.runTransaction(async (tx: Transaction) => {
      const fresh = await tx.get(threadRef(number));
      if (
        !fresh.exists ||
        Date.now() - num(fresh.data()?.discordSyncedAt) < DISCORD_SYNC_MS
      ) {
        return false;
      }
      tx.update(threadRef(number), { discordSyncedAt: Date.now() });
      return true;
    });
    if (!claimed) return 0;

    const result = await readFeedbackReplies(
      discord,
      typeof data.discordLastMessageId === "string"
        ? data.discordLastMessageId
        : null,
    );
    if (!result?.newestId) return 0;

    const batch = firestore.batch();
    for (const reply of result.replies) {
      batch.set(entriesRef(number).doc(`discord-${reply.messageId}`), {
        type: "comment",
        body: reply.body.slice(0, FEEDBACK_COMMENT_MAX),
        ...authorFields({
          uid: null,
          name: reply.authorName,
          avatar: reply.authorAvatar,
          isOwner: false,
        }),
        source: "discord",
        discordMessageId: reply.messageId,
        createdAt: Timestamp.fromDate(reply.createdAt),
      });
    }
    const last = result.replies.at(-1);
    batch.update(threadRef(number), {
      discordLastMessageId: result.newestId,
      ...(last
        ? {
            commentCount: FieldValue.increment(result.replies.length),
            updatedAt: Timestamp.fromDate(last.createdAt),
          }
        : {}),
    });
    await batch.commit();

    if (last) {
      await notifyAuthor(
        data,
        number,
        {
          uid: null,
          name: last.authorName,
          avatar: last.authorAvatar,
          isOwner: false,
        },
        { type: "feedback_reply", snippet: last.body },
        viewerUid,
      );
    }
    return result.replies.length;
  } catch (error) {
    console.error(`[feedback] Discord sync of #${number} failed`, error);
    return 0;
  }
};

/** Who liked a thread: the site's +1s by their profiles, then Discord's reactions. */
const readLikers = async (data: DocumentData): Promise<FeedbackLiker[]> => {
  const uids: string[] = Array.isArray(data.voterUids)
    ? data.voterUids.filter((uid: unknown) => typeof uid === "string")
    : [];
  const shown = uids.slice(0, LIKERS_SHOWN);
  const users = shown.length
    ? await firestore.getAll(...shown.map((uid) => userRef(uid)))
    : [];
  const site: FeedbackLiker[] = users.map(
    (user: { id: string; data: () => DocumentData | undefined }) => ({
      uid: user.id,
      name: user.data()?.displayName ?? "Player",
      avatar: user.data()?.avatar ?? null,
      source: "site" as const,
    }),
  );
  const discord: FeedbackLiker[] = (
    Array.isArray(data.discordLikers) ? data.discordLikers : []
  ).map((liker: FeedbackDiscordLiker) => ({
    uid: null,
    name: liker.name,
    avatar: liker.avatar ?? null,
    source: "discord" as const,
  }));
  return [...site, ...discord];
};

export async function readFeedbackThread(
  session: PlayerSession,
  number: number,
): Promise<FeedbackThread> {
  const snap = await threadRef(number).get();
  if (!snap.exists) throw new FeedbackError("NOT_FOUND");
  const data = snap.data() ?? {};

  const imported = await syncDiscordReplies(number, data, session.uid);
  const entries = await entriesRef(number)
    .orderBy("createdAt", "asc")
    .limit(ENTRIES_LIMIT)
    .get();

  const summary = toSummary(data, session.uid);
  const discord = discordOf(data);
  const timeline: FeedbackEntry[] = entries.docs.map(
    (doc: { id: string; data: () => DocumentData }) =>
      toEntry(doc.id, doc.data()),
  );

  return {
    ...summary,
    commentCount: summary.commentCount + imported,
    updatedAt: imported
      ? (timeline.at(-1)?.createdAt ?? summary.updatedAt)
      : summary.updatedAt,
    body: data.body ?? "",
    client: data.client ?? null,
    entries: timeline,
    editedAt: data.editedAt ? iso(data.editedAt) : null,
    discordUrl: discord ? feedbackDiscordUrl(discord) : null,
    likers: await readLikers(data),
    canClose: canCloseThread(session, data),
    canEdit: canEditFeedbackPost(session, data),
    canModerate: session.isOwner,
  };
}

export async function createFeedbackThread(
  session: PlayerSession,
  input: Record<string, unknown>,
): Promise<{ number: number }> {
  const title = requireText(input.title, FEEDBACK_TITLE_MAX);
  const body = requireText(input.body, FEEDBACK_BODY_MAX);
  if (!isKind(input.kind)) throw new FeedbackError("BAD_INPUT");
  const kind = input.kind;
  const client =
    typeof input.client === "string"
      ? input.client.trim().slice(0, FEEDBACK_CLIENT_MAX) || null
      : null;
  const author = sessionAuthor(session);

  const number = await firestore.runTransaction(async (tx: Transaction) => {
    const counter = await tx.get(counterRef());
    const spend = await spendDaily(
      tx,
      session,
      "threads",
      FEEDBACK_THREADS_PER_DAY,
    );

    const next = Math.max(1, num(counter.data()?.next));
    const now = FieldValue.serverTimestamp();
    tx.set(counterRef(), { next: next + 1 });
    tx.set(threadRef(next), {
      number: next,
      title,
      body,
      kind,
      status: "open",
      closeReason: null,
      closedByUid: null,
      ...authorFields(author),
      client,
      createdAt: now,
      updatedAt: now,
      commentCount: 0,
      voteCount: 0,
      voterUids: [],
      discordThreadId: null,
      discordGuildId: null,
      discordError: null,
      discordLastMessageId: null,
      discordSyncedAt: 0,
    });
    spend();
    return next;
  });

  await attachDiscordPost(number, {
    number,
    title,
    body,
    kind,
    client,
    author,
  });

  return { number };
}

/** The Discord posts among `threadIds` that already have a thread on the board. */
const knownDiscordThreads = async (
  threadIds: string[],
): Promise<Set<string>> => {
  const known = new Set<string>();
  for (let start = 0; start < threadIds.length; start += IN_QUERY_MAX) {
    const snap = await firestore
      .collection(THREADS)
      .where(
        "discordThreadId",
        "in",
        threadIds.slice(start, start + IN_QUERY_MAX),
      )
      .get();
    for (const doc of snap.docs as Array<{ data: () => DocumentData }>) {
      known.add(String(doc.data().discordThreadId));
    }
  }
  return known;
};

/** The likers as stored on a thread, and how many there are. */
const likerFields = (likers: FeedbackDiscordLiker[]) => ({
  discordLikers: likers,
  discordLikeCount: likers.length,
});

/**
 * Files one post opened on Discord as an open thread with a link back to the
 * site; its replies come along at once. Returns the number, or null when it was
 * a bot's post or another run filed it first.
 */
const importDiscordPost = async (
  context: FeedbackDiscordContext,
  listed: NonNullable<
    Awaited<ReturnType<typeof listDiscordFeedbackPosts>>
  >[number],
): Promise<number | null> => {
  const { post: read, likers } = await readDiscordFeedbackPost(
    listed.post,
    listed.kind,
  );
  if (read.byBot) return null;

  const author: FeedbackAuthor = {
    uid: null,
    name: read.authorName,
    avatar: read.authorAvatar,
    isOwner: false,
  };

  const created = await firestore.runTransaction(async (tx: Transaction) => {
    const [counter, existing] = await Promise.all([
      tx.get(counterRef()),
      tx.get(
        firestore
          .collection(THREADS)
          .where("discordThreadId", "==", read.threadId)
          .limit(1),
      ),
    ]);
    if (!existing.empty) return null;

    const next = Math.max(1, num(counter.data()?.next));
    const createdAt = Timestamp.fromDate(read.createdAt);
    const data = {
      number: next,
      title: clip(read.title, FEEDBACK_TITLE_MAX),
      body: read.body.slice(0, FEEDBACK_BODY_MAX),
      kind: read.kind,
      status: "open",
      closeReason: null,
      closedByUid: null,
      ...authorFields(author),
      client: null,
      source: "discord",
      createdAt,
      updatedAt: createdAt,
      commentCount: 0,
      voteCount: 0,
      voterUids: [],
      ...likerFields(likers),
      discordThreadId: read.threadId,
      discordGuildId: read.guildId,
      discordError: null,
      discordLastMessageId: null,
      discordLinkMessageId: null,
      discordSyncedAt: 0,
      discordRefreshedAt: Date.now(),
    };
    tx.set(counterRef(), { next: next + 1 });
    tx.set(threadRef(next), data);
    return data;
  });
  if (!created) return null;

  const discord = { threadId: read.threadId, guildId: read.guildId };
  const linkId = await linkImportedFeedbackPost(discord, created.number);
  if (linkId) {
    await threadRef(created.number).update({ discordLinkMessageId: linkId });
  }
  await syncDiscordReplies(created.number, created, "");
  return created.number;
};

/**
 * Closes a thread because its Discord post was tagged closed (Done, Rejected…):
 * the timeline says so, a completed one pays its author, the author hears
 * about it, and the link message comes off the post. Silent on Discord
 * otherwise — the tag already said it there.
 */
const closeFromDiscord = async (
  context: FeedbackDiscordContext,
  number: number,
  closeReason: FeedbackCloseReason,
): Promise<boolean> => {
  const closed = await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    const data = snap.data();
    if (!snap.exists || !data || data.status === "closed") return null;

    const now = FieldValue.serverTimestamp();
    const paid = earnsDoneReward(data, closeReason, null);
    tx.update(threadRef(number), {
      status: "closed",
      closeReason,
      closedByUid: null,
      updatedAt: now,
    });
    tx.set(entriesRef(number).doc(), {
      type: "closed",
      body: "",
      ...authorFields(DISCORD_ACTOR),
      source: "discord",
      closeReason,
      createdAt: now,
    });
    if (paid) payDoneReward(tx, number, data.authorUid);
    return { data, paid };
  });
  if (!closed) return false;

  await notifyAuthor(closed.data, number, DISCORD_ACTOR, {
    type: "feedback_closed",
    closeReason,
    ...(closed.paid ? { tokens: FEEDBACK_DONE_REWARD_TOKENS } : {}),
  });
  const discord = discordOf(closed.data);
  if (discord) {
    await removeFeedbackLink(
      discord,
      context,
      typeof closed.data.discordLinkMessageId === "string"
        ? closed.data.discordLinkMessageId
        : null,
    );
  }
  return true;
};

/**
 * Reads an open thread's Discord post again: who reacted, the opening text a
 * thread filed without it, a tag that closed it — and the replies since.
 */
const refreshDiscordThread = async (
  context: FeedbackDiscordContext,
  number: number,
  data: DocumentData,
): Promise<"closed" | "refreshed" | "failed"> => {
  const discord = discordOf(data);
  if (!discord) return "failed";
  const state = await readDiscordPostState(discord, context);
  await threadRef(number).update({
    discordRefreshedAt: Date.now(),
    ...(state?.likers ? likerFields(state.likers) : {}),
    ...(state?.body &&
    data.source === "discord" &&
    data.body === DISCORD_EMPTY_BODY
      ? { body: state.body.slice(0, FEEDBACK_BODY_MAX) }
      : {}),
  });
  if (!state) return "failed";

  await syncDiscordReplies(number, data, "");
  if (state.closeReason) {
    return (await closeFromDiscord(context, number, state.closeReason))
      ? "closed"
      : "refreshed";
  }
  return "refreshed";
};

/**
 * The board's side of Discord, run by a cron. Files the open posts people
 * opened straight in the feedback forums (ones a Done or Rejected tag already
 * closed stay off the board), then reads a batch of open threads' posts again — reactions, replies, the
 * text a post was filed without, and a Done or Rejected tag that closes it.
 *
 * Safe to run twice at once: each import is written in a transaction that
 * looks for its post again first, and each close in one that checks the
 * thread is still open.
 */
export async function syncDiscordFeedback(): Promise<{
  imported: number[];
  waiting: number;
  refreshed: number;
  closed: number[];
}> {
  const done = {
    imported: [] as number[],
    waiting: 0,
    refreshed: 0,
    closed: [] as number[],
  };
  const context = await readFeedbackDiscordContext();
  if (!context) return done;

  const listed = (await listDiscordFeedbackPosts(context)) ?? [];
  const known = await knownDiscordThreads(listed.map(({ post }) => post.id));
  // A post its tags already close is history, not a report: it stays off the
  // board (owner's call, 2026-12-08).
  const fresh = listed.filter(
    ({ post, closeReason }) => !closeReason && !known.has(post.id),
  );
  done.waiting = Math.max(0, fresh.length - IMPORT_PER_RUN);
  for (const entry of fresh.slice(0, IMPORT_PER_RUN)) {
    const number = await importDiscordPost(context, entry);
    if (number !== null) done.imported.push(number);
  }

  const open = await firestore
    .collection(THREADS)
    .where("status", "==", "open")
    .limit(LIST_LIMIT)
    .get();
  const due = (open.docs as Array<{ data: () => DocumentData }>)
    .map((doc) => doc.data())
    .filter(
      (data) => discordOf(data) && !done.imported.includes(num(data.number)),
    )
    .sort((a, b) => num(a.discordRefreshedAt) - num(b.discordRefreshedAt))
    .slice(0, REFRESH_PER_RUN);

  for (const data of due) {
    const number = num(data.number);
    try {
      const outcome = await refreshDiscordThread(context, number, data);
      if (outcome !== "failed") done.refreshed += 1;
      if (outcome === "closed") done.closed.push(number);
    } catch (error) {
      console.error(`[feedback] Discord refresh of #${number} failed`, error);
    }
  }
  return done;
}

export async function addFeedbackComment(
  session: PlayerSession,
  number: number,
  rawBody: unknown,
): Promise<FeedbackThread> {
  const body = requireText(rawBody, FEEDBACK_COMMENT_MAX);
  const author = sessionAuthor(session);
  const entryRef = entriesRef(number).doc();

  const data = await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    if (!snap.exists) throw new FeedbackError("NOT_FOUND");
    const spend = await spendDaily(
      tx,
      session,
      "comments",
      FEEDBACK_COMMENTS_PER_DAY,
    );

    tx.set(entryRef, {
      type: "comment",
      body,
      ...authorFields(author),
      source: "site",
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(threadRef(number), {
      commentCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
    spend();
    return snap.data() ?? {};
  });

  // A thread whose post failed to open gets another go with its first comment.
  const discord =
    discordOf(data) ??
    (await attachDiscordPost(number, postInput(number, data)));
  if (discord) {
    const messageId = await postFeedbackComment(discord, number, {
      body,
      author,
    });
    if (messageId) await entryRef.update({ discordMessageId: messageId });
  }

  await notifyAuthor(data, number, author, {
    type: "feedback_reply",
    snippet: body,
  });

  return readFeedbackThread(session, number);
}

export async function setFeedbackStatus(
  session: PlayerSession,
  number: number,
  status: unknown,
  reason: unknown,
): Promise<FeedbackThread> {
  if (status !== "open" && status !== "closed") {
    throw new FeedbackError("BAD_INPUT");
  }
  const closeReason: FeedbackCloseReason | null =
    status === "closed" ? (isCloseReason(reason) ? reason : "completed") : null;
  const author = sessionAuthor(session);

  const changed = await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    if (!snap.exists) throw new FeedbackError("NOT_FOUND");
    const data = snap.data() ?? {};
    if (!canCloseThread(session, data)) throw new FeedbackError("FORBIDDEN");
    if ((data.status === "closed" ? "closed" : "open") === status) return null;

    const now = FieldValue.serverTimestamp();
    tx.update(threadRef(number), {
      status,
      closeReason,
      closedByUid: status === "closed" ? session.uid : null,
      updatedAt: now,
    });
    tx.set(entriesRef(number).doc(), {
      type: status === "closed" ? "closed" : "reopened",
      body: "",
      ...authorFields(author),
      source: "site",
      closeReason,
      createdAt: now,
    });
    const paid = earnsDoneReward(data, closeReason, session.uid);
    if (paid) payDoneReward(tx, number, data.authorUid);
    return { data, paid };
  });

  if (changed) {
    const discord = discordOf(changed.data);
    if (discord) {
      await postFeedbackStatus(
        discord,
        closeReason
          ? { status: "closed", reason: closeReason, actor: author.name }
          : { status: "open", actor: author.name },
      );
    }
    if (closeReason) {
      await notifyAuthor(changed.data, number, author, {
        type: "feedback_closed",
        closeReason,
        ...(changed.paid ? { tokens: FEEDBACK_DONE_REWARD_TOKENS } : {}),
      });
    }
  }

  return readFeedbackThread(session, number);
}

/**
 * Its author fixes a thread's title and text. Not a new event in the timeline
 * and not activity on the board — the thread keeps its place — just the
 * "edited" mark, and the Discord post brought up to date.
 */
export async function editFeedbackThread(
  session: PlayerSession,
  number: number,
  input: Record<string, unknown>,
): Promise<FeedbackThread> {
  const title = requireText(input.title, FEEDBACK_TITLE_MAX);
  const body = requireText(input.body, FEEDBACK_BODY_MAX);

  const edited = await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    if (!snap.exists) throw new FeedbackError("NOT_FOUND");
    const data = snap.data() ?? {};
    if (!canEditFeedbackPost(session, data)) {
      throw new FeedbackError("FORBIDDEN");
    }
    if (data.title === title && data.body === body) return null;

    tx.update(threadRef(number), {
      title,
      body,
      editedAt: FieldValue.serverTimestamp(),
    });
    return data;
  });

  const discord = edited ? discordOf(edited) : null;
  if (edited && discord) {
    await editFeedbackPost(
      discord,
      postInput(number, { ...edited, title, body }),
      edited.title !== title,
    );
  }

  return readFeedbackThread(session, number);
}

/** Its author fixes a comment, on Discord too when the site put it there. */
export async function editFeedbackComment(
  session: PlayerSession,
  number: number,
  entryId: unknown,
  rawBody: unknown,
): Promise<FeedbackThread> {
  if (typeof entryId !== "string" || !entryId) {
    throw new FeedbackError("BAD_INPUT");
  }
  const body = requireText(rawBody, FEEDBACK_COMMENT_MAX);
  const entryRef = entriesRef(number).doc(entryId);

  const edited = await firestore.runTransaction(async (tx: Transaction) => {
    const [thread, entry] = await Promise.all([
      tx.get(threadRef(number)),
      tx.get(entryRef),
    ]);
    if (!thread.exists || !entry.exists) throw new FeedbackError("NOT_FOUND");
    const entryData = entry.data() ?? {};
    if ((entryData.type ?? "comment") !== "comment") {
      throw new FeedbackError("BAD_INPUT");
    }
    if (!canEditFeedbackPost(session, entryData)) {
      throw new FeedbackError("FORBIDDEN");
    }
    if (entryData.body === body) return null;

    tx.update(entryRef, { body, editedAt: FieldValue.serverTimestamp() });
    return { thread: thread.data() ?? {}, entry: entryData };
  });

  const discord = edited ? discordOf(edited.thread) : null;
  if (edited && discord && typeof edited.entry.discordMessageId === "string") {
    await editFeedbackMessage(discord, edited.entry.discordMessageId, number, {
      body,
      author: authorOf(edited.entry),
    });
  }

  return readFeedbackThread(session, number);
}

/** Owner only: files a thread under another label. */
export async function relabelFeedbackThread(
  session: PlayerSession,
  number: number,
  kind: unknown,
): Promise<FeedbackThread> {
  if (!session.isOwner) throw new FeedbackError("FORBIDDEN");
  if (!isKind(kind)) throw new FeedbackError("BAD_INPUT");

  const changed = await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    if (!snap.exists) throw new FeedbackError("NOT_FOUND");
    const data = snap.data() ?? {};
    if (data.kind === kind) return null;

    tx.update(threadRef(number), { kind });
    tx.set(entriesRef(number).doc(), {
      type: "relabeled",
      body: "",
      ...authorFields(sessionAuthor(session)),
      source: "site",
      kind,
      createdAt: FieldValue.serverTimestamp(),
    });
    return data;
  });

  const discord = changed ? discordOf(changed) : null;
  if (discord) await retagFeedbackPost(discord, kind);

  return readFeedbackThread(session, number);
}

/** Owner only: removes a thread — spam, mostly — with its Discord post. */
export async function deleteFeedbackThread(
  session: PlayerSession,
  number: number,
): Promise<{ ok: true }> {
  if (!session.isOwner) throw new FeedbackError("FORBIDDEN");
  const snap = await threadRef(number).get();
  if (!snap.exists) throw new FeedbackError("NOT_FOUND");

  await firestore.recursiveDelete(threadRef(number));
  const discord = discordOf(snap.data() ?? {});
  if (discord) await deleteFeedbackPost(discord);

  return { ok: true };
}

/** Its author or the owner takes a comment down, from Discord too when the site put it there. */
export async function deleteFeedbackComment(
  session: PlayerSession,
  number: number,
  entryId: unknown,
): Promise<FeedbackThread> {
  if (typeof entryId !== "string" || !entryId) {
    throw new FeedbackError("BAD_INPUT");
  }
  const entryRef = entriesRef(number).doc(entryId);

  const removed = await firestore.runTransaction(async (tx: Transaction) => {
    const [thread, entry] = await Promise.all([
      tx.get(threadRef(number)),
      tx.get(entryRef),
    ]);
    if (!thread.exists || !entry.exists) throw new FeedbackError("NOT_FOUND");
    const entryData = entry.data() ?? {};
    if ((entryData.type ?? "comment") !== "comment") {
      throw new FeedbackError("BAD_INPUT");
    }
    if (!session.isOwner && entryData.authorUid !== session.uid) {
      throw new FeedbackError("FORBIDDEN");
    }

    tx.delete(entryRef);
    tx.update(threadRef(number), { commentCount: FieldValue.increment(-1) });
    return { thread: thread.data() ?? {}, entry: entryData };
  });

  const discord = discordOf(removed.thread);
  if (
    discord &&
    removed.entry.source !== "discord" &&
    typeof removed.entry.discordMessageId === "string"
  ) {
    await deleteFeedbackMessage(discord, removed.entry.discordMessageId);
  }

  return readFeedbackThread(session, number);
}

/** A thumbs-up: on, or off again. The count is the voter list's length, so it cannot drift. */
export async function toggleFeedbackVote(
  uid: string,
  number: number,
): Promise<{ voteCount: number; hasMyVote: boolean }> {
  return firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(threadRef(number));
    if (!snap.exists) throw new FeedbackError("NOT_FOUND");
    const stored = snap.data()?.voterUids;
    const voters: string[] = Array.isArray(stored) ? stored : [];
    const had = voters.includes(uid);
    const voteCount = voters.length + (had ? -1 : 1);

    tx.update(threadRef(number), {
      voterUids: had ? FieldValue.arrayRemove(uid) : FieldValue.arrayUnion(uid),
      voteCount,
    });
    return { voteCount, hasMyVote: !had };
  });
}
