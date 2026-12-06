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
 * Needs DISCORD_BOT_TOKEN and DISCORD_FEEDBACK_CHANNEL_ID — best a forum
 * channel (one post per thread; tags named Bug / Question / Feedback get
 * applied), a text channel works too (a thread started from the bot's message).
 * Without them every function here answers null and the board runs on its own.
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

/** The names a forum tag may go by for each label, lower case. */
const TAG_NAMES: Record<FeedbackKind, string[]> = {
  bug: ["bug", "bugs", "bug report"],
  question: ["question", "questions", "pytanie", "help"],
  feedback: ["feedback", "idea", "ideas", "suggestion", "suggestions"],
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

const feedbackChannelId = (): string | null =>
  isDiscordBotConfigured()
    ? (process.env.DISCORD_FEEDBACK_CHANNEL_ID ?? null)
    : null;

export const isFeedbackDiscordConfigured = (): boolean =>
  feedbackChannelId() !== null;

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

interface ChannelInfo {
  type: number;
  available_tags?: Array<{ id: string; name: string }>;
}

const readChannel = (channelId: string) =>
  discordCall<ChannelInfo>("GET", `/channels/${channelId}`);

const isForum = (channel: ChannelInfo): boolean =>
  channel.type === CHANNEL_TYPE_FORUM || channel.type === CHANNEL_TYPE_MEDIA;

/** The forum tag that stands for a label, when the forum has one by a name we know. */
export const matchFeedbackTag = (
  tags: Array<{ id: string; name: string }>,
  kind: FeedbackKind,
): string | null =>
  tags.find((tag) => TAG_NAMES[kind].includes(tag.name.trim().toLowerCase()))
    ?.id ?? null;

type ThreadResponse = { id: string; guild_id: string };

const toThread = (
  thread: ThreadResponse | null,
): FeedbackDiscordThread | null =>
  thread ? { threadId: thread.id, guildId: thread.guild_id } : null;

/** Opens the thread's Discord post. Null when Discord is off or refuses. */
export const openFeedbackPost = async (
  input: FeedbackPostInput,
): Promise<FeedbackDiscordThread | null> => {
  const channelId = feedbackChannelId();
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

/** Posts a comment written on the site into the post. Returns the message id, or null. */
export const postFeedbackComment = async (
  discord: FeedbackDiscordThread,
  number: number,
  comment: { body: string; author: FeedbackAuthor },
): Promise<string | null> => {
  if (!isFeedbackDiscordConfigured()) return null;

  const message = await discordCall<{ id: string }>(
    "POST",
    `/channels/${discord.threadId}/messages`,
    {
      embeds: [
        {
          author: embedAuthor(comment.author),
          description: describe(comment.body, number),
          color: comment.author.isOwner ? 0xf5b700 : 0x52525b,
        },
      ],
      allowed_mentions: { parse: [] },
    },
  );
  return message?.id ?? null;
};

/**
 * Tells the post the thread was closed or reopened, and archives or wakes it
 * to match: a closed thread drops out of the forum's active list.
 */
export const postFeedbackStatus = async (
  discord: FeedbackDiscordThread,
  change:
    | { status: "closed"; reason: FeedbackCloseReason; actor: string }
    | { status: "open"; actor: string },
): Promise<void> => {
  if (!isFeedbackDiscordConfigured()) return;
  const path = `/channels/${discord.threadId}`;

  if (change.status === "open") {
    await discordCall("PATCH", path, { archived: false });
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
  await discordCall("PATCH", path, { archived: true });
};

/** Moves a forum post to the new label's tag, when the forum has one. */
export const retagFeedbackPost = async (
  discord: FeedbackDiscordThread,
  kind: FeedbackKind,
): Promise<void> => {
  const channelId = feedbackChannelId();
  if (!channelId) return;
  const channel = await readChannel(channelId);
  if (!channel || !isForum(channel)) return;

  const tag = matchFeedbackTag(channel.available_tags ?? [], kind);
  if (tag) {
    await discordCall("PATCH", `/channels/${discord.threadId}`, {
      applied_tags: [tag],
    });
  }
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
}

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
      const files = (message.attachments ?? []).map((file) => file.url);
      const body = [message.content.trim(), ...files]
        .filter(Boolean)
        .join("\n");
      if (!body) return null;
      return {
        messageId: message.id,
        body,
        authorName: message.author.global_name || message.author.username,
        authorAvatar: message.author.avatar
          ? `https://cdn.discordapp.com/avatars/${message.author.id}/${message.author.avatar}.png?size=64`
          : null,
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
