import type {
  FeedbackAuthor,
  FeedbackCloseReason,
  FeedbackKind,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import {
  DISCORD_SITE,
  discordCall,
  discordChannelUrl,
  isDiscordBotConfigured,
  linkButtons,
} from "lib/discord/discordBot";

/**
 * The feedback board's side of the bot (see lib/discord/discordBot): a Discord
 * post per thread, a message in it for every comment and status change, and
 * the replies people write on Discord read back onto the site.
 *
 * Needs only DISCORD_BOT_TOKEN: each label posts to its own channel on the
 * Riff Quest server (FEEDBACK_CHANNELS below). Best forum channels: one post
 * per thread, closing applies the forum's status tag (Done, Resolved,
 * Rejected…), and tags named Bug / Question / Feedback mark the label. A text
 * channel works too (a thread started from the bot's message). Without the
 * token every function here answers null and the board runs on its own.
 *
 * The bot needs: View Channel, Send Messages, Send Messages in Threads, Create
 * Public Threads, Embed Links, Read Message History, Manage Threads (archive and
 * delete). Reading replies back needs the Message Content intent switched on
 * in the Developer Portal; without it Discord sends the messages empty and
 * they are skipped.
 */

/** A post goes quiet after a week; a new comment wakes it up again. */
const AUTO_ARCHIVE_MINUTES = 10080;

const CHANNEL_TYPE_FORUM = 15;
const CHANNEL_TYPE_MEDIA = 16;

/** Embed descriptions take 4096; leave room for the "read the rest" line. */
const DESCRIPTION_MAX = 3800;

const KIND_LABEL: Record<FeedbackKind, string> = {
  bug: "Bug",
  question: "Question",
  feedback: "Feedback",
};

/** The names a forum tag may go by for each label, as tagKey() spells them. */
const TAG_NAMES: Record<FeedbackKind, string[]> = {
  bug: ["bug", "bugs", "bug report"],
  question: ["question", "questions", "pytanie", "help"],
  feedback: ["feedback", "idea", "ideas", "suggestion", "suggestions"],
};

/**
 * Status tags a forum may have, as tagKey() spells them. "active" is the
 * in-progress kind: it comes off when a thread closes, and stays on reopen.
 */
const STATUS_TAG_NAMES: Record<FeedbackCloseReason | "active", string[]> = {
  completed: ["done", "resolved", "fixed", "completed", "solved"],
  not_planned: ["rejected", "not planned", "wont fix", "wontfix", "declined"],
  duplicate: ["duplicate"],
  active: ["in progress", "work in progress", "wip"],
};

const KIND_COLOR: Record<FeedbackKind, number> = {
  bug: 0xf43f5e,
  question: 0x3b82f6,
  feedback: 0xa855f7,
};

const CLOSE_TEXT: Record<FeedbackCloseReason, string> = {
  completed: "closed this as completed ✅",
  not_planned: "closed this as not planned",
  duplicate: "closed this as a duplicate",
};

/**
 * The Riff Quest server's forum for each label. Channel ids aren't secret, so
 * they live here rather than in the environment (owner's call, 2026-12-06).
 */
const FEEDBACK_CHANNELS: Record<FeedbackKind, string> = {
  bug: "1510298339470741615", // #bugs-problems
  question: "1518320809100316782", // #feedback
  feedback: "1523265954799419547", // #feature-ideas
};

/** The channel a label's threads are posted in; null while the bot is off. */
export const feedbackChannelId = (kind: FeedbackKind): string | null =>
  isDiscordBotConfigured() ? FEEDBACK_CHANNELS[kind] : null;

export const isFeedbackDiscordConfigured = (): boolean =>
  isDiscordBotConfigured();

export interface FeedbackDiscordThread {
  threadId: string;
  guildId: string;
}

export const feedbackDiscordUrl = ({
  guildId,
  threadId,
}: FeedbackDiscordThread): string => discordChannelUrl(guildId, threadId);

export const feedbackThreadUrl = (number: number): string =>
  `${DISCORD_SITE}/feedback/${number}`;

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const profileUrl = (author: FeedbackAuthor): string | undefined =>
  author.uid ? `${DISCORD_SITE}/user/${author.uid}` : undefined;

/** The embed author line: the name, and that it came from the site. */
const embedAuthor = (author: FeedbackAuthor) => ({
  name: `${author.name}${author.isOwner ? " · riff.quest" : ""}`.slice(0, 256),
  ...(profileUrl(author) ? { url: profileUrl(author) } : {}),
  ...(author.avatar ? { icon_url: author.avatar } : {}),
});

/**
 * Embeds render masked links, so a player's `[riff.quest](https://elsewhere)`
 * would show one address and open another. Escaped brackets print as brackets.
 */
export const escapeMaskedLinks = (text: string): string =>
  text.replace(/[[\]]/g, (bracket) => `\\${bracket}`);

/** The body, cut to fit, with a pointer to the rest when it was cut. */
const describe = (body: string, number: number): string => {
  const safe = escapeMaskedLinks(body);
  return safe.length > DESCRIPTION_MAX
    ? `${clip(safe, DESCRIPTION_MAX)}\n\n[Read the rest on riff.quest](${feedbackThreadUrl(number)})`
    : safe;
};

export interface FeedbackPostInput {
  number: number;
  title: string;
  body: string;
  kind: FeedbackKind;
  client: string | null;
  author: FeedbackAuthor;
}

const postName = ({ number, title }: FeedbackPostInput): string =>
  clip(`#${number} · ${title}`, 100);

const starterMessage = (input: FeedbackPostInput) => ({
  embeds: [
    {
      author: embedAuthor(input.author),
      title: clip(`${KIND_LABEL[input.kind]}: ${input.title}`, 256),
      url: feedbackThreadUrl(input.number),
      description: describe(input.body, input.number),
      color: KIND_COLOR[input.kind],
      ...(input.client
        ? { fields: [{ name: "App", value: input.client, inline: true }] }
        : {}),
      footer: { text: `riff.quest feedback · #${input.number}` },
    },
  ],
  components: linkButtons([
    { label: "Open on riff.quest", url: feedbackThreadUrl(input.number) },
  ]),
  // Titles and bodies are the player's own text — they must never ping anyone.
  allowed_mentions: { parse: [] },
});

interface ForumTag {
  id: string;
  name: string;
}

interface ChannelInfo {
  type: number;
  guild_id?: string;
  available_tags?: ForumTag[];
  /** Threads: the forum or channel the thread lives in, and its tags. */
  parent_id?: string | null;
  applied_tags?: string[];
}

const readChannel = (channelId: string) =>
  discordCall<ChannelInfo>("GET", `/channels/${channelId}`);

const isForum = (channel: ChannelInfo): boolean =>
  channel.type === CHANNEL_TYPE_FORUM || channel.type === CHANNEL_TYPE_MEDIA;

/** A tag's name without emoji, punctuation or case: "🛠 In-Progress" → "in progress". */
const tagKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/[\s-]+/g, " ")
    .trim();

const findTag = (tags: ForumTag[], names: string[]): string | null =>
  tags.find((tag) => names.includes(tagKey(tag.name)))?.id ?? null;

const tagsNamed = (tags: ForumTag[], names: string[]): Set<string> =>
  new Set(
    tags.filter((tag) => names.includes(tagKey(tag.name))).map((tag) => tag.id),
  );

/** The forum tag that stands for a label, when the forum has one by a name we know. */
export const matchFeedbackTag = (
  tags: ForumTag[],
  kind: FeedbackKind,
): string | null => findTag(tags, TAG_NAMES[kind]);

/** Discord takes at most five tags on a post. */
const MAX_APPLIED_TAGS = 5;

/**
 * The post's tags after a close or a reopen. Closing swaps any status or
 * in-progress tag for the one matching the reason, when the forum has it;
 * reopening takes the closed-state tags off. Tags the board doesn't know
 * (On Roadmap, a moderator's own) stay as they are.
 */
export const nextStatusTags = (
  available: ForumTag[],
  applied: string[],
  change:
    | { status: "closed"; reason: FeedbackCloseReason }
    | { status: "open" },
): string[] => {
  const closedNames = [
    ...STATUS_TAG_NAMES.completed,
    ...STATUS_TAG_NAMES.not_planned,
    ...STATUS_TAG_NAMES.duplicate,
  ];
  const managed = tagsNamed(
    available,
    change.status === "closed"
      ? [...closedNames, ...STATUS_TAG_NAMES.active]
      : closedNames,
  );
  const kept = applied.filter((id) => !managed.has(id));
  if (change.status === "open") return kept;

  const reasonTag = findTag(available, STATUS_TAG_NAMES[change.reason]);
  return reasonTag ? [...kept.slice(0, MAX_APPLIED_TAGS - 1), reasonTag] : kept;
};

/** The post's own tags and the tags its forum offers. Null outside a forum. */
const readPostTags = async (
  threadId: string,
): Promise<{ applied: string[]; available: ForumTag[] } | null> => {
  const thread = await readChannel(threadId);
  if (!thread?.parent_id) return null;
  const forum = await readChannel(thread.parent_id);
  if (!forum || !isForum(forum)) return null;
  return {
    applied: thread.applied_tags ?? [],
    available: forum.available_tags ?? [],
  };
};

const sameTags = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

/** The status tags for a change, as a PATCH field — empty when nothing moves. */
const statusTagPatch = async (
  threadId: string,
  change: Parameters<typeof nextStatusTags>[2],
): Promise<{ applied_tags?: string[] }> => {
  const tags = await readPostTags(threadId);
  if (!tags) return {};
  const next = nextStatusTags(tags.available, tags.applied, change);
  return sameTags(next, tags.applied) ? {} : { applied_tags: next };
};

type ThreadResponse = { id: string; guild_id: string };

const toThread = (
  thread: ThreadResponse | null,
): FeedbackDiscordThread | null =>
  thread ? { threadId: thread.id, guildId: thread.guild_id } : null;

/** Opens the thread's Discord post. Null when Discord is off or refuses. */
export const openFeedbackPost = async (
  input: FeedbackPostInput,
): Promise<FeedbackDiscordThread | null> => {
  const channelId = feedbackChannelId(input.kind);
  if (!channelId) return null;

  const channel = await readChannel(channelId);
  if (!channel) return null;

  if (isForum(channel)) {
    const tag = matchFeedbackTag(channel.available_tags ?? [], input.kind);
    return toThread(
      await discordCall<ThreadResponse>(
        "POST",
        `/channels/${channelId}/threads`,
        {
          name: postName(input),
          auto_archive_duration: AUTO_ARCHIVE_MINUTES,
          message: starterMessage(input),
          ...(tag ? { applied_tags: [tag] } : {}),
        },
      ),
    );
  }

  const message = await discordCall<{ id: string }>(
    "POST",
    `/channels/${channelId}/messages`,
    starterMessage(input),
  );
  if (!message) return null;

  return toThread(
    await discordCall<ThreadResponse>(
      "POST",
      `/channels/${channelId}/messages/${message.id}/threads`,
      { name: postName(input), auto_archive_duration: AUTO_ARCHIVE_MINUTES },
    ),
  );
};

/**
 * Puts an edited thread on its post: the opening message always, the post's
 * name only when the title changed — Discord lets a channel be renamed twice
 * in ten minutes, so a fix to the text alone must not spend one.
 * On an archived (closed) post Discord refuses; the site keeps the new text.
 */
export const editFeedbackPost = async (
  discord: FeedbackDiscordThread,
  input: FeedbackPostInput,
  titleChanged: boolean,
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  // The opening message's id is the post's own.
  await discordCall(
    "PATCH",
    `/channels/${discord.threadId}/messages/${discord.threadId}`,
    starterMessage(input),
  );
  if (titleChanged) {
    await discordCall("PATCH", `/channels/${discord.threadId}`, {
      name: postName(input),
    });
  }
};

interface FeedbackCommentInput {
  body: string;
  author: FeedbackAuthor;
}

const commentMessage = (number: number, comment: FeedbackCommentInput) => ({
  embeds: [
    {
      author: embedAuthor(comment.author),
      description: describe(comment.body, number),
      color: comment.author.isOwner ? 0xf5b700 : 0x52525b,
    },
  ],
  allowed_mentions: { parse: [] },
});

/** Posts a comment written on the site into the post. Returns the message id, or null. */
export const postFeedbackComment = async (
  discord: FeedbackDiscordThread,
  number: number,
  comment: FeedbackCommentInput,
): Promise<string | null> => {
  if (!isFeedbackDiscordConfigured()) return null;

  const message = await discordCall<{ id: string }>(
    "POST",
    `/channels/${discord.threadId}/messages`,
    commentMessage(number, comment),
  );
  return message?.id ?? null;
};

/** Puts a comment's new text on the message the site posted for it. */
export const editFeedbackMessage = async (
  discord: FeedbackDiscordThread,
  messageId: string,
  number: number,
  comment: FeedbackCommentInput,
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  await discordCall(
    "PATCH",
    `/channels/${discord.threadId}/messages/${messageId}`,
    commentMessage(number, comment),
  );
};

/**
 * Tells the post the thread was closed or reopened, and archives or wakes it
 * to match: a closed thread drops out of the forum's active list. On a forum
 * the status tag follows too (Done / Resolved / Rejected, whichever it has).
 */
export const postFeedbackStatus = async (
  discord: FeedbackDiscordThread,
  change:
    | { status: "closed"; reason: FeedbackCloseReason; actor: string }
    | { status: "open"; actor: string },
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  const path = `/channels/${discord.threadId}`;

  const tags = await statusTagPatch(
    discord.threadId,
    change.status === "open"
      ? { status: "open" }
      : { status: "closed", reason: change.reason },
  );

  if (change.status === "open") {
    await discordCall("PATCH", path, { archived: false, ...tags });
    await discordCall("POST", `${path}/messages`, {
      content: `🟢 **${change.actor}** reopened this on riff.quest.`,
      allowed_mentions: { parse: [] },
    });
    return;
  }

  await discordCall("POST", `${path}/messages`, {
    content: `🟣 **${change.actor}** ${CLOSE_TEXT[change.reason]} on riff.quest.`,
    allowed_mentions: { parse: [] },
  });
  // The message above woke the post if it had gone quiet; now it can close.
  await discordCall("PATCH", path, { archived: true, ...tags });
};

/**
 * Swaps a forum post's label tag for the new label's, when its forum has
 * label tags; status tags stay. A post can't move between channels, so a
 * relabel never moves it to the new label's forum.
 */
export const retagFeedbackPost = async (
  discord: FeedbackDiscordThread,
  kind: FeedbackKind,
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  const tags = await readPostTags(discord.threadId);
  const tag = tags && matchFeedbackTag(tags.available, kind);
  if (!tags || !tag) return;

  const labelTags = tagsNamed(tags.available, Object.values(TAG_NAMES).flat());
  const kept = tags.applied.filter((id) => !labelTags.has(id));
  await discordCall("PATCH", `/channels/${discord.threadId}`, {
    applied_tags: [tag, ...kept.slice(0, MAX_APPLIED_TAGS - 1)],
  });
};

export const deleteFeedbackPost = async (
  discord: FeedbackDiscordThread,
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  await discordCall("DELETE", `/channels/${discord.threadId}`);
};

export const deleteFeedbackMessage = async (
  discord: FeedbackDiscordThread,
  messageId: string,
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  await discordCall(
    "DELETE",
    `/channels/${discord.threadId}/messages/${messageId}`,
  );
};

interface DiscordMessage {
  id: string;
  type: number;
  content: string;
  timestamp: string;
  author: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
  attachments?: Array<{ url: string; filename: string }>;
  reactions?: DiscordReaction[];
}

interface DiscordReaction {
  count: number;
  emoji: { id: string | null; name: string | null };
}

/** A message's text and its attachments' links, one per line. Empty without Message Content. */
const messageBody = (message: DiscordMessage): string =>
  [
    message.content.trim(),
    ...(message.attachments ?? []).map((file) => file.url),
  ]
    .filter(Boolean)
    .join("\n");

const avatarUrl = (author: DiscordMessage["author"]): string | null =>
  author.avatar
    ? `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png?size=64`
    : null;

/** A reply somebody wrote on Discord, ready to become a comment. */
export interface FeedbackDiscordReply {
  messageId: string;
  body: string;
  authorName: string;
  authorAvatar: string | null;
  createdAt: Date;
}

/** Discord ids are snowflakes: a longer one is newer, equal lengths compare as text. */
export const isNewerSnowflake = (a: string, b: string): boolean =>
  a.length !== b.length ? a.length > b.length : a > b;

/** Plain replies and replies-to-a-message; joins, pins and the like are not comments. */
const MESSAGE_TYPES = new Set([0, 19]);

/**
 * What people wrote in the post after `afterId`, oldest first, and the newest
 * message id seen (the bot's own included) as the next cursor. The bot's own
 * messages — the opening post, mirrored comments — are skipped, and so is
 * anything Discord sent without content (no Message Content intent).
 */
export const toFeedbackReplies = (
  messages: DiscordMessage[],
): { replies: FeedbackDiscordReply[]; newestId: string | null } => {
  const sorted = [...messages].sort((a, b) =>
    a.id === b.id ? 0 : isNewerSnowflake(a.id, b.id) ? 1 : -1,
  );

  const replies = sorted
    .filter((message) => !message.author.bot && MESSAGE_TYPES.has(message.type))
    .map((message): FeedbackDiscordReply | null => {
      const body = messageBody(message);
      if (!body) return null;
      return {
        messageId: message.id,
        body,
        authorName: message.author.global_name || message.author.username,
        authorAvatar: avatarUrl(message.author),
        createdAt: new Date(message.timestamp),
      };
    })
    .filter((reply): reply is FeedbackDiscordReply => reply !== null);

  return { replies, newestId: sorted.at(-1)?.id ?? null };
};

/** Reads the post's new messages. Null when Discord is off or refuses. */
export const readFeedbackReplies = async (
  discord: FeedbackDiscordThread,
  afterId: string | null,
): Promise<{
  replies: FeedbackDiscordReply[];
  newestId: string | null;
} | null> => {
  if (!isFeedbackDiscordConfigured()) return null;
  // The opening post's id is the thread's own, so "after the thread" reads
  // everything said in it from the start.
  const after = afterId ?? discord.threadId;
  const messages = await discordCall<DiscordMessage[]>(
    "GET",
    `/channels/${discord.threadId}/messages?after=${after}&limit=100`,
  );
  if (!messages) return null;
  return toFeedbackReplies(messages);
};

/** Discord ids carry their own creation time: milliseconds since 2015 in the top bits. */
export const snowflakeDate = (id: string): Date =>
  new Date(Number(BigInt(id) >> BigInt(22)) + 1420070400000);

const KIND_BY_CHANNEL = new Map<string, FeedbackKind>(
  (Object.entries(FEEDBACK_CHANNELS) as Array<[FeedbackKind, string]>).map(
    ([kind, channelId]) => [channelId, kind],
  ),
);

/** A post as Discord lists it among a server's active threads. */
export interface DiscordForumPost {
  id: string;
  guild_id: string;
  parent_id?: string | null;
  owner_id?: string;
  name: string;
  applied_tags?: string[];
}

/**
 * The posts in the feedback forums that people opened on Discord, oldest
 * first, with the label their forum stands for. The bot's own posts — the
 * ones the site opened — are left out: they are on the board already.
 */
export const pickDiscordFeedbackPosts = (
  threads: DiscordForumPost[],
  botId: string,
): Array<{ post: DiscordForumPost; kind: FeedbackKind }> =>
  threads
    .filter((thread) => thread.owner_id !== botId)
    .map((post) => ({ post, kind: KIND_BY_CHANNEL.get(post.parent_id ?? "") }))
    .filter(
      (entry): entry is { post: DiscordForumPost; kind: FeedbackKind } =>
        entry.kind !== undefined,
    )
    .sort((a, b) =>
      a.post.id === b.post.id
        ? 0
        : isNewerSnowflake(a.post.id, b.post.id)
          ? 1
          : -1,
    );

const CLOSE_REASON_ORDER: FeedbackCloseReason[] = [
  "completed",
  "not_planned",
  "duplicate",
];

/**
 * What a post's tags say about it: closed as completed (Done, Resolved…), not
 * planned (Rejected…) or a duplicate — or null while none of its tags closes it.
 */
export const closeReasonFromTags = (
  available: ForumTag[],
  applied: string[],
): FeedbackCloseReason | null =>
  CLOSE_REASON_ORDER.find((reason) => {
    const ids = tagsNamed(available, STATUS_TAG_NAMES[reason]);
    return applied.some((id) => ids.has(id));
  }) ?? null;

/** What one run of the Discord sync asks Discord once: the server, the bot, each forum's tags. */
export interface FeedbackDiscordContext {
  guildId: string;
  botId: string;
  forumTags: Map<string, ForumTag[]>;
}

/**
 * Reads the context for a run. Null when Discord is off or refuses — the bot's
 * own id included, since without it the site's own posts can't be told apart.
 */
export const readFeedbackDiscordContext =
  async (): Promise<FeedbackDiscordContext | null> => {
    if (!isFeedbackDiscordConfigured()) return null;
    const channelIds = Object.values(FEEDBACK_CHANNELS);
    const [me, ...forums] = await Promise.all([
      discordCall<{ id: string }>("GET", "/users/@me"),
      ...channelIds.map(readChannel),
    ]);
    const guildId = forums.find((forum) => forum?.guild_id)?.guild_id;
    if (!me || !guildId) return null;
    return {
      guildId,
      botId: me.id,
      forumTags: new Map(
        channelIds.map((id, index) => [
          id,
          forums[index]?.available_tags ?? [],
        ]),
      ),
    };
  };

/** The tags a post has, read as a close reason against its own forum's tags. */
const postCloseReason = (
  context: FeedbackDiscordContext,
  post: { parent_id?: string | null; applied_tags?: string[] },
): FeedbackCloseReason | null =>
  closeReasonFromTags(
    context.forumTags.get(post.parent_id ?? "") ?? [],
    post.applied_tags ?? [],
  );

/**
 * The open posts in the feedback forums that somebody other than the bot
 * started, and what their tags say. Null when Discord refuses.
 */
export const listDiscordFeedbackPosts = async (
  context: FeedbackDiscordContext,
): Promise<Array<{
  post: DiscordForumPost;
  kind: FeedbackKind;
  closeReason: FeedbackCloseReason | null;
}> | null> => {
  const active = await discordCall<{ threads: DiscordForumPost[] }>(
    "GET",
    `/guilds/${context.guildId}/threads/active`,
  );
  if (!active) return null;
  return pickDiscordFeedbackPosts(active.threads, context.botId).map(
    (entry) => ({
      ...entry,
      closeReason: postCloseReason(context, entry.post),
    }),
  );
};

/** Somebody who reacted to a post's opening message on Discord. */
export interface FeedbackDiscordLiker {
  id: string;
  name: string;
  avatar: string | null;
}

/** The people behind a post's reactions, once each whatever they reacted with; bots left out. */
export const mergeDiscordLikers = (
  lists: Array<DiscordMessage["author"][]>,
): FeedbackDiscordLiker[] => {
  const people = new Map<string, FeedbackDiscordLiker>();
  for (const user of lists.flat()) {
    if (user.bot || people.has(user.id)) continue;
    people.set(user.id, {
      id: user.id,
      name: user.global_name || user.username,
      avatar: avatarUrl(user),
    });
  }
  return [...people.values()];
};

/** Reactions read per post: a handful of emoji covers every post we have. */
const MAX_REACTIONS_READ = 5;

const emojiKey = ({ id, name }: DiscordReaction["emoji"]): string =>
  id ? `${name ?? "_"}:${id}` : (name ?? "");

/**
 * Everybody who reacted to the opening message (its id is the post's own).
 * Null when Discord refused one of the lists: half a list would read as people
 * taking their likes back.
 */
const readDiscordLikers = async (
  threadId: string,
  reactions: DiscordReaction[] = [],
): Promise<FeedbackDiscordLiker[] | null> => {
  const lists: Array<DiscordMessage["author"][]> = [];
  for (const reaction of reactions.slice(0, MAX_REACTIONS_READ)) {
    const key = emojiKey(reaction.emoji);
    if (!key) continue;
    const users = await discordCall<DiscordMessage["author"][]>(
      "GET",
      `/channels/${threadId}/messages/${threadId}/reactions/${encodeURIComponent(key)}?limit=100`,
    );
    if (!users) return null;
    lists.push(users);
  }
  return mergeDiscordLikers(lists);
};

const readStarter = (threadId: string) =>
  discordCall<DiscordMessage>(
    "GET",
    `/channels/${threadId}/messages/${threadId}`,
  );

/** A post somebody opened on Discord, ready to become a thread on the board. */
export interface DiscordFeedbackPost {
  threadId: string;
  guildId: string;
  kind: FeedbackKind;
  title: string;
  body: string;
  authorName: string;
  authorAvatar: string | null;
  createdAt: Date;
  /** The opening message came from a bot: not somebody's report. */
  byBot: boolean;
}

/** What the board shows when Discord sent the opening message without its text. */
export const DISCORD_EMPTY_BODY = "Posted on Discord.";

/**
 * A forum post and its opening message as one thread. The message may be
 * missing (deleted) or empty (no Message Content intent): the post's name
 * still makes the title, and the body says where it was written.
 */
export const toDiscordFeedbackPost = (
  post: DiscordForumPost,
  kind: FeedbackKind,
  starter: DiscordMessage | null,
): DiscordFeedbackPost => ({
  threadId: post.id,
  guildId: post.guild_id,
  kind,
  title: post.name.trim() || "Untitled",
  body: (starter && messageBody(starter)) || DISCORD_EMPTY_BODY,
  authorName: starter
    ? starter.author.global_name || starter.author.username
    : "Discord",
  authorAvatar: starter ? avatarUrl(starter.author) : null,
  createdAt: starter ? new Date(starter.timestamp) : snowflakeDate(post.id),
  byBot: Boolean(starter?.author.bot),
});

/** Reads a post's opening message and who reacted to it. */
export const readDiscordFeedbackPost = async (
  post: DiscordForumPost,
  kind: FeedbackKind,
): Promise<{ post: DiscordFeedbackPost; likers: FeedbackDiscordLiker[] }> => {
  const starter = await readStarter(post.id);
  return {
    post: toDiscordFeedbackPost(post, kind, starter),
    likers: starter
      ? ((await readDiscordLikers(post.id, starter.reactions)) ?? [])
      : [],
  };
};

/** Where a post stands on Discord now: its tags, its opening text, who reacted. */
export interface DiscordPostState {
  closeReason: FeedbackCloseReason | null;
  /** Null when Discord sent no text (deleted, or no Message Content intent). */
  body: string | null;
  /** Null when they couldn't all be read: keep the ones stored. */
  likers: FeedbackDiscordLiker[] | null;
}

/** Reads a thread's post again. Null when Discord refuses. */
export const readDiscordPostState = async (
  discord: FeedbackDiscordThread,
  context: FeedbackDiscordContext,
): Promise<DiscordPostState | null> => {
  const [thread, starter] = await Promise.all([
    readChannel(discord.threadId),
    readStarter(discord.threadId),
  ]);
  if (!thread) return null;
  return {
    closeReason: postCloseReason(context, thread),
    body: (starter && messageBody(starter)) || null,
    likers: starter
      ? await readDiscordLikers(discord.threadId, starter.reactions)
      : null,
  };
};

/** How the bot's link message starts — and how an old one is found again. */
const LINK_MARK = "📌";

/**
 * Ties a post opened on Discord to the thread it became: a message with the
 * board's number and a link to the site. Returns the message id, or null.
 */
export const linkImportedFeedbackPost = async (
  discord: FeedbackDiscordThread,
  number: number,
): Promise<string | null> => {
  if (!isFeedbackDiscordConfigured()) return null;
  const message = await discordCall<{ id: string }>(
    "POST",
    `/channels/${discord.threadId}/messages`,
    {
      content: `${LINK_MARK} This is now **#${number}** on the riff.quest feedback board — replies here show up there too.`,
      components: linkButtons([
        { label: "Open on riff.quest", url: feedbackThreadUrl(number) },
      ]),
      allowed_mentions: { parse: [] },
    },
  );
  return message?.id ?? null;
};

/**
 * Takes the link message off a post that is done with: a resolved post has no
 * need to point anywhere. Uses the stored id, or looks for the bot's message
 * among the post's latest when an older run didn't keep it.
 */
export const removeFeedbackLink = async (
  discord: FeedbackDiscordThread,
  context: FeedbackDiscordContext,
  messageId: string | null,
): Promise<void> => {
  let id = messageId;
  if (!id) {
    const recent = await discordCall<DiscordMessage[]>(
      "GET",
      `/channels/${discord.threadId}/messages?limit=50`,
    );
    id =
      recent?.find(
        (message) =>
          message.author.id === context.botId &&
          message.content.startsWith(LINK_MARK),
      )?.id ?? null;
  }
  if (id) await deleteFeedbackMessage(discord, id);
};
