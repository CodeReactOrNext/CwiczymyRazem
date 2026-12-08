import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";
import { describe, expect, it } from "vitest";

import { describeClient, findSimilarThreads, splitLinks } from "./feedbackText";

const UA = {
  chromeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  firefoxMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  electronWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) riff-quest/0.2.17 Chrome/130.0.0.0 Electron/33.0.0 Safari/537.36",
};

describe("describeClient", () => {
  it("names the browser and the system on the web", () => {
    expect(describeClient(UA.chromeWindows, null)).toBe(
      "Web · Chrome on Windows",
    );
    expect(describeClient(UA.edgeWindows, null)).toBe("Web · Edge on Windows");
    expect(describeClient(UA.firefoxMac, null)).toBe("Web · Firefox on macOS");
    expect(describeClient(UA.chromeAndroid, null)).toBe(
      "Web · Chrome on Android",
    );
  });

  it("does not take an iPhone for a Mac", () => {
    expect(describeClient(UA.safariIphone, null)).toBe("Web · Safari on iOS");
  });

  it("gives the desktop app's own version instead of the browser", () => {
    expect(describeClient(UA.electronWindows, "0.2.17")).toBe(
      "Desktop 0.2.17 · Windows",
    );
  });

  it("falls back to plain Web for an agent it cannot read", () => {
    expect(describeClient("curl/8.0", null)).toBe("Web");
  });
});

describe("splitLinks", () => {
  it("keeps plain text as one part", () => {
    expect(splitLinks("no links here")).toEqual([
      { type: "text", value: "no links here" },
    ]);
  });

  it("cuts links out of the text and leaves trailing punctuation behind", () => {
    expect(
      splitLinks("see https://riff.quest/songs. Then (https://x.y/a?b=1)"),
    ).toEqual([
      { type: "text", value: "see " },
      { type: "link", value: "https://riff.quest/songs" },
      { type: "text", value: ". Then (" },
      { type: "link", value: "https://x.y/a?b=1" },
      { type: "text", value: ")" },
    ]);
  });

  it("does not link a javascript: or bare-domain string", () => {
    expect(splitLinks("javascript:alert(1) riff.quest")).toEqual([
      { type: "text", value: "javascript:alert(1) riff.quest" },
    ]);
  });
});

const thread = (number: number, title: string): FeedbackThreadSummary => ({
  number,
  title,
  kind: "bug",
  status: "open",
  closeReason: null,
  author: { uid: "u", name: "A", avatar: null, isOwner: false },
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  commentCount: 0,
  voteCount: 0,
  discordLikeCount: 0,
  hasMyVote: false,
});

describe("findSimilarThreads", () => {
  const threads = [
    thread(1, "Metronome drifts after pausing the session"),
    thread(2, "Tab freezes when the metronome is paused"),
    thread(3, "Add a dark theme for the tuner"),
  ];

  it("finds threads sharing at least two words, best match first", () => {
    expect(
      findSimilarThreads("Metronome drifts after a pause", threads).map(
        (found) => found.number,
      ),
    ).toEqual([1]);
    expect(
      findSimilarThreads("metronome paused and freezes", threads).map(
        (found) => found.number,
      ),
    ).toEqual([2]);
  });

  it("stays quiet for a title too short to judge", () => {
    expect(findSimilarThreads("Metronome", threads)).toEqual([]);
    expect(findSimilarThreads("", threads)).toEqual([]);
  });
});
