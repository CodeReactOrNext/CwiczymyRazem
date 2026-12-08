import { afterEach, describe, expect, it, vi } from "vitest";

import {
  closeReasonFromTags,
  DISCORD_EMPTY_BODY,
  escapeMaskedLinks,
  feedbackChannelId,
  isFeedbackDiscordConfigured,
  isNewerSnowflake,
  matchFeedbackTag,
  mergeDiscordLikers,
  nextStatusTags,
  pickDiscordFeedbackPosts,
  snowflakeDate,
  toDiscordFeedbackPost,
  toFeedbackReplies,
} from "./feedbackDiscord";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("feedbackChannelId", () => {
  it("sends each label to its own forum", () => {
    vi.stubEnv("DISCORD_BOT_TOKEN", "token");

    expect(feedbackChannelId("bug")).toBe("1510298339470741615");
    expect(feedbackChannelId("question")).toBe("1518320809100316782");
    expect(feedbackChannelId("feedback")).toBe("1523265954799419547");
    expect(isFeedbackDiscordConfigured()).toBe(true);
  });

  it("is off while the bot is", () => {
    vi.stubEnv("DISCORD_BOT_TOKEN", "");

    expect(feedbackChannelId("bug")).toBeNull();
    expect(isFeedbackDiscordConfigured()).toBe(false);
  });
});

describe("nextStatusTags", () => {
  // The tags riff.quest's own #feedback forum has.
  const forum = [
    { id: "wip", name: "🛠 in-progress" },
    { id: "done", name: "✅ resolved" },
    { id: "no", name: "❌ rejected" },
    { id: "road", name: "On Roadmap" },
  ];

  it("swaps in-progress for the tag the reason stands for", () => {
    expect(
      nextStatusTags(forum, ["wip", "road"], {
        status: "closed",
        reason: "completed",
      }),
    ).toEqual(["road", "done"]);
    expect(
      nextStatusTags(forum, [], { status: "closed", reason: "not_planned" }),
    ).toEqual(["no"]);
  });

  it("only clears status tags when the forum has none for the reason", () => {
    expect(
      nextStatusTags(forum, ["wip", "road"], {
        status: "closed",
        reason: "duplicate",
      }),
    ).toEqual(["road"]);
    expect(
      nextStatusTags([{ id: "d", name: "Done" }], ["x"], {
        status: "closed",
        reason: "not_planned",
      }),
    ).toEqual(["x"]);
  });

  it("takes the closed-state tag off on reopen and keeps work in progress", () => {
    expect(
      nextStatusTags(forum, ["done", "wip", "road"], { status: "open" }),
    ).toEqual(["wip", "road"]);
  });

  it("keeps within Discord's five tags", () => {
    const many = ["a", "b", "c", "d", "e"];
    const result = nextStatusTags(forum, many, {
      status: "closed",
      reason: "completed",
    });
    expect(result).toHaveLength(5);
    expect(result.at(-1)).toBe("done");
  });
});

describe("escapeMaskedLinks", () => {
  it("stops a player's text from hiding a link behind other words", () => {
    expect(escapeMaskedLinks("[riff.quest](https://evil.example)")).toBe(
      "\\[riff.quest\\](https://evil.example)",
    );
    expect(escapeMaskedLinks("no brackets")).toBe("no brackets");
  });
});

const message = (
  id: string,
  fields: Partial<{
    content: string;
    type: number;
    bot: boolean;
    attachments: Array<{ url: string; filename: string }>;
  }> = {},
) => ({
  id,
  type: fields.type ?? 0,
  content: fields.content ?? `message ${id}`,
  timestamp: "2026-12-06T10:00:00.000Z",
  author: {
    id: "42",
    username: "marek_g",
    global_name: "Marek",
    avatar: "abc",
    bot: fields.bot ?? false,
  },
  attachments: fields.attachments,
});

describe("isNewerSnowflake", () => {
  it("compares ids as numbers, not as text", () => {
    expect(isNewerSnowflake("1000", "999")).toBe(true);
    expect(isNewerSnowflake("999", "1000")).toBe(false);
    expect(isNewerSnowflake("1235", "1234")).toBe(true);
  });
});

describe("matchFeedbackTag", () => {
  const tags = [
    { id: "t1", name: "Bug" },
    { id: "t2", name: " Ideas " },
    { id: "t3", name: "Question" },
  ];

  it("finds a label's tag by any of its names, ignoring case and spaces", () => {
    expect(matchFeedbackTag(tags, "bug")).toBe("t1");
    expect(matchFeedbackTag(tags, "feedback")).toBe("t2");
    expect(matchFeedbackTag(tags, "question")).toBe("t3");
  });

  it("reads past emoji and dashes in a tag's name", () => {
    expect(matchFeedbackTag([{ id: "e", name: "🐛 Bug-Report" }], "bug")).toBe(
      "e",
    );
  });

  it("answers null when the forum has no such tag", () => {
    expect(matchFeedbackTag([{ id: "x", name: "General" }], "bug")).toBeNull();
  });
});

describe("toFeedbackReplies", () => {
  it("returns people's replies oldest first, with the newest id as the cursor", () => {
    const { replies, newestId } = toFeedbackReplies([
      message("300", { content: "third" }),
      message("100", { content: "first" }),
      message("200", { content: "second" }),
    ]);

    expect(replies.map((reply) => reply.body)).toEqual([
      "first",
      "second",
      "third",
    ]);
    expect(newestId).toBe("300");
    expect(replies[0]).toMatchObject({
      messageId: "100",
      authorName: "Marek",
      authorAvatar: "https://cdn.discordapp.com/avatars/42/abc.png?size=64",
    });
  });

  it("skips the bot's own messages but still moves the cursor past them", () => {
    const { replies, newestId } = toFeedbackReplies([
      message("100", { content: "from a player" }),
      message("200", { content: "mirrored from the site", bot: true }),
    ]);

    expect(replies.map((reply) => reply.messageId)).toEqual(["100"]);
    expect(newestId).toBe("200");
  });

  it("skips joins, pins and messages Discord sent without content", () => {
    const { replies } = toFeedbackReplies([
      message("100", { type: 6 }),
      message("200", { content: "   " }),
      message("300", { type: 19, content: "a reply to a reply" }),
    ]);

    expect(replies.map((reply) => reply.messageId)).toEqual(["300"]);
  });

  it("keeps a screenshot-only message as its link", () => {
    const { replies } = toFeedbackReplies([
      message("100", {
        content: "",
        attachments: [{ url: "https://cdn/shot.png", filename: "shot.png" }],
      }),
    ]);

    expect(replies[0].body).toBe("https://cdn/shot.png");
  });

  it("has no cursor for an empty page", () => {
    expect(toFeedbackReplies([])).toEqual({ replies: [], newestId: null });
  });
});

describe("snowflakeDate", () => {
  it("reads the creation time out of a Discord id", () => {
    expect(snowflakeDate("175928847299117063").toISOString()).toBe(
      "2016-04-30T11:18:25.796Z",
    );
  });
});

describe("pickDiscordFeedbackPosts", () => {
  const post = (id: string, parent: string, owner = "player") => ({
    id,
    guild_id: "g",
    parent_id: parent,
    owner_id: owner,
    name: `Post ${id}`,
  });

  it("keeps people's posts in the feedback forums, oldest first, labelled by forum", () => {
    const picked = pickDiscordFeedbackPosts(
      [
        post("300", "1523265954799419547"),
        post("200", "1510298339470741615"),
        post("250", "999"), // another channel
        post("100", "1518320809100316782", "bot"), // the site's own post
      ],
      "bot",
    );

    expect(picked.map((entry) => [entry.post.id, entry.kind])).toEqual([
      ["200", "bug"],
      ["300", "feedback"],
    ]);
  });
});

describe("toDiscordFeedbackPost", () => {
  const post = {
    id: "175928847299117063",
    guild_id: "g",
    parent_id: "1510298339470741615",
    owner_id: "u",
    name: "  Tuner jumps  ",
  };

  it("takes the title from the post and the body from its opening message", () => {
    expect(
      toDiscordFeedbackPost(post, "bug", {
        id: post.id,
        type: 0,
        content: "  It jumps on low E.  ",
        timestamp: "2026-12-08T10:00:00.000Z",
        author: { id: "u", username: "ola", global_name: "Ola", avatar: "abc" },
        attachments: [{ url: "https://cdn/x.png", filename: "x.png" }],
      }),
    ).toEqual({
      threadId: post.id,
      guildId: "g",
      kind: "bug",
      title: "Tuner jumps",
      body: "It jumps on low E.\nhttps://cdn/x.png",
      authorName: "Ola",
      authorAvatar: "https://cdn.discordapp.com/avatars/u/abc.png?size=64",
      createdAt: new Date("2026-12-08T10:00:00.000Z"),
      byBot: false,
    });
  });

  it("still makes a thread when the opening message can't be read", () => {
    expect(toDiscordFeedbackPost(post, "bug", null)).toMatchObject({
      title: "Tuner jumps",
      body: DISCORD_EMPTY_BODY,
      authorName: "Discord",
      authorAvatar: null,
      createdAt: snowflakeDate(post.id),
      byBot: false,
    });
  });
});

describe("closeReasonFromTags", () => {
  const forum = [
    { id: "done", name: "✅ Done" },
    { id: "wip", name: "👷 Work in progress" },
    { id: "no", name: "❌ Rejected" },
    { id: "dup", name: "Duplicate" },
  ];

  it("reads a closed tag as its reason", () => {
    expect(closeReasonFromTags(forum, ["wip", "done"])).toBe("completed");
    expect(closeReasonFromTags(forum, ["no"])).toBe("not_planned");
    expect(closeReasonFromTags(forum, ["dup"])).toBe("duplicate");
  });

  it("leaves a post open while none of its tags closes it", () => {
    expect(closeReasonFromTags(forum, ["wip"])).toBeNull();
    expect(closeReasonFromTags(forum, [])).toBeNull();
    expect(closeReasonFromTags([], ["done"])).toBeNull();
  });
});

describe("mergeDiscordLikers", () => {
  it("counts each person once whatever they reacted with, and no bots", () => {
    const ola = { id: "1", username: "ola", global_name: "Ola", avatar: null };
    const boris = { id: "2", username: "boris", avatar: "abc" };
    const bot = { id: "3", username: "riffquest", bot: true };

    expect(mergeDiscordLikers([[ola, boris, bot], [ola]])).toEqual([
      { id: "1", name: "Ola", avatar: null },
      {
        id: "2",
        name: "boris",
        avatar: "https://cdn.discordapp.com/avatars/2/abc.png?size=64",
      },
    ]);
  });
});
