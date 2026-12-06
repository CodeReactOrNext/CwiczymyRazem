import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";

/**
 * Where the app was running when somebody filed a bug, in words the owner can
 * act on — "Desktop 0.2.17 · Windows", "Web · Chrome on Android". No version
 * numbers for browsers: they change weekly and say little about our bugs.
 */
export const describeClient = (
  userAgent: string,
  desktopVersion: string | null,
): string => {
  const os = /iPhone|iPad|iPod/.test(userAgent)
    ? "iOS"
    : /Android/.test(userAgent)
      ? "Android"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "macOS"
          : /CrOS/.test(userAgent)
            ? "ChromeOS"
            : /Linux/.test(userAgent)
              ? "Linux"
              : null;

  if (desktopVersion) {
    return [`Desktop ${desktopVersion}`, os].filter(Boolean).join(" · ");
  }

  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\/|FxiOS\//.test(userAgent)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : null;

  const where = [browser, os].filter(Boolean).join(" on ");
  return where ? `Web · ${where}` : "Web";
};

export type TextPart =
  | { type: "text"; value: string }
  | { type: "link"; value: string };

/** A link ends before trailing punctuation: "see https://x.y/z." links "https://x.y/z". */
const URL_PATTERN = /https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]/g;

/** Splits plain text into text and links, so a body can be shown without any HTML of its own. */
export const splitLinks = (text: string): TextPart[] => {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    if (start > last)
      parts.push({ type: "text", value: text.slice(last, start) });
    parts.push({ type: "link", value: match[0] });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
};

/** Long enough to count, too common to tell two titles apart. */
const STOP_WORDS = new Set([
  "about",
  "after",
  "also",
  "been",
  "could",
  "does",
  "even",
  "from",
  "have",
  "into",
  "just",
  "like",
  "make",
  "more",
  "only",
  "should",
  "some",
  "than",
  "that",
  "then",
  "there",
  "they",
  "this",
  "very",
  "what",
  "when",
  "will",
  "with",
  "would",
  "your",
]);

/** Words worth matching on: four letters or more, lower case, no duplicates. */
const keywords = (text: string): string[] => [
  ...new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 4 && !STOP_WORDS.has(word)),
  ),
];

/**
 * Threads that look like the one being written, for "maybe it's already
 * reported". At least two shared words — one is too often "guitar" or "song".
 */
export const findSimilarThreads = (
  title: string,
  threads: FeedbackThreadSummary[],
  limit = 3,
): FeedbackThreadSummary[] => {
  const wanted = keywords(title);
  if (wanted.length < 2) return [];

  return threads
    .map((thread) => {
      const words = new Set(keywords(thread.title));
      return {
        thread,
        shared: wanted.filter((word) => words.has(word)).length,
      };
    })
    .filter(({ shared }) => shared >= 2)
    .sort((a, b) => b.shared - a.shared || b.thread.number - a.thread.number)
    .slice(0, limit)
    .map(({ thread }) => thread);
};
