import { describe, expect, it } from "vitest";

import {
  escapeMaskedLinks,
  isNewerSnowflake,
  matchFeedbackTag,
  toFeedbackReplies,
} from "./feedbackDiscord";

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
