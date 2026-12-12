/**
 * How the Community list shows a plan's name. Authors may name a plan however
 * they like; the list only tidies what made it messy to read — shouting in
 * capitals, decoration in front of the name, a date that goes stale. What the
 * author saved is never changed.
 */

/** Words that stay in capitals when a shouted name is lowered. */
const KEEP_UPPERCASE = new Set([
  "CAGED",
  "BPM",
  "PIMA",
  "DADGAD",
  "EADGBE",
  "DIY",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
]);

const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

/** 2026-06-14, 14.06.2026, 5/11/26, Jun 14, 14 June 2026 — dates written into a name. */
const dateRegExp = (flags: string) =>
  new RegExp(
    [
      "\\b\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}\\b",
      "\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}\\b",
      `\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
      `\\b\\d{1,2}\\s+${MONTH}(?:\\s+\\d{4})?\\b`,
    ].join("|"),
    flags,
  );

const lettersOf = (word: string) => word.replace(/[^\p{L}]/gu, "");

const isShouted = (title: string): boolean => {
  const letters = title
    .split(/\s+/)
    .filter((word) => !KEEP_UPPERCASE.has(lettersOf(word)))
    .join("")
    .match(/\p{L}/gu);
  return (
    !!letters &&
    letters.length >= 4 &&
    letters.every((c) => c === c.toUpperCase() && c !== c.toLowerCase())
  );
};

/** Sentence case, keeping the words in KEEP_UPPERCASE as they are. */
const toSentenceCase = (title: string): string => {
  let first = true;
  return title
    .split(" ")
    .map((word) => {
      const letters = lettersOf(word);
      if (KEEP_UPPERCASE.has(letters)) {
        if (letters) first = false;
        return word;
      }
      let lowered = word.toLowerCase();
      if (first && /\p{L}/u.test(lowered)) {
        lowered = lowered.replace(/\p{L}/u, (c) => c.toUpperCase());
        first = false;
      }
      return lowered;
    })
    .join(" ");
};

/**
 * A name typed all in lower case starts with a capital. Not when its first word
 * already has a capital in it (iPhone, ii-V-I) or is a roman numeral.
 */
const capitalizeFirst = (title: string): string => {
  const firstWord = title.split(" ")[0];
  if (!/^\p{Ll}/u.test(title) || /\p{Lu}/u.test(firstWord)) return title;
  if (/^[ivx]+$/i.test(lettersOf(firstWord))) return title;
  return title.charAt(0).toUpperCase() + title.slice(1);
};

export const displayPlanTitle = (raw: string): string => {
  const original = raw.trim();
  let title = original
    .replace(dateRegExp("gi"), " ")
    // The brackets a removed date leaves behind: "Routine (Jun 14)".
    .replace(/[([{]\s*[)\]}]/g, " ")
    .replace(/_+/g, " ")
    // Decoration in front of the name and after it: "!!! ", "★ ", " ★", "...".
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/[^\p{L}\p{N})]+$/u, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Nothing readable left (a name that was only a date or symbols): show it as saved.
  if (!/\p{L}/u.test(title)) return original;

  return isShouted(title) ? toSentenceCase(title) : capitalizeFirst(title);
};
