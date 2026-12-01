/**
 * Search and duplicate-check fields of a library song, computed the same way
 * by the client (adding a song), the admin route and the backfill script.
 *
 * Firestore can only match a field by its start, so on its own it could find
 * "Enter Sandman" for "enter" but never for "sandman" or "metallica enter".
 * `search_words` lists every word of the title and artist with its beginnings
 * ("san", "sand", … "sandman"): a search asks for one word with
 * array-contains and checks the rest of the query on what comes back.
 * `match_key` is one spelling for all versions of a track, to catch duplicates.
 */

/** Longest word beginning stored; longer typed words are looked up by this much. */
export const SEARCH_PREFIX_MAX = 12;
const SEARCH_PREFIX_MIN = 2;
const SEARCH_WORDS_CAP = 150;

/** Lowercase, no accents, letters and digits only, single spaces. */
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The words of a title, artist or query, folded. */
export const nameWords = (text: string) => fold(text).split(" ").filter(Boolean);

/** Words that mark a " - …" or "(…)" part of a title as a version, not the name. */
const VERSION_WORDS =
  /\b(live|remaster(ed)?|acoustic|version|mix|remix|edit|mono|stereo|demo|instrumental|radio|single|deluxe|bonus|unplugged|session|feat|ft|with|from|\d{4})\b/i;

/** The title without its version notes: "Everlong - Acoustic Version" → "Everlong". */
const baseTitleOf = (title: string) => {
  const [name, ...parts] = title.split(/\s+[-–—]\s+/);
  // Only a version note goes: "In Death - Is Life" is a song of its own.
  const kept = [name, ...parts.filter((part) => !VERSION_WORDS.test(part))].join(" - ");
  return kept.replace(/\s*[([]([^)\]]*)[)\]]/g, (bracket: string, inside: string) =>
    VERSION_WORDS.test(inside) ? "" : bracket
  );
};

/**
 * The same song however it is spelled: case, accents, apostrophes, version
 * notes ("- 2015 Remaster", "(Live)", "- Acoustic Version"), a stray "*",
 * "feat." guests. So Nirvana's "Come As You Are - Live" and the library's
 * "Come As You Are" count as one, while "In Death - Is Life" and "In Death -
 * Is Death" stay two.
 */
export const songMatchKey = (title: string, artist: string) => {
  const mainArtist = artist.split(/,|&|\s+(?:feat\.?|ft\.?|featuring|with|x)\s+/i)[0];
  return `${fold(baseTitleOf(title))}|${fold(mainArtist)}`;
};

/** Chinese, Japanese and Korean run words together without spaces. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

const addBeginnings = (words: Set<string>, word: string) => {
  const longest = Math.min(word.length, SEARCH_PREFIX_MAX);
  for (let end = SEARCH_PREFIX_MIN; end <= longest; end++) words.add(word.slice(0, end));
};

/**
 * Every word of title and artist, plus each word's beginnings from 2 letters.
 * A CJK word ("凛として時雨") is also searchable from each of its characters
 * ("時雨"), since no space marks where its words start.
 */
export const buildSearchWords = (title: string, artist: string): string[] => {
  const all = [...nameWords(title), ...nameWords(artist)];
  const words = new Set<string>();
  for (const word of all) {
    addBeginnings(words, word);
    words.add(word);
  }
  // After every plain word, so the cap trims these first.
  for (const word of all.filter((w) => CJK.test(w))) {
    for (let start = 1; start < word.length - 1; start++) addBeginnings(words, word.slice(start));
  }
  return Array.from(words).slice(0, SEARCH_WORDS_CAP);
};

export const songSearchFields = (title: string, artist: string) => ({
  search_words: buildSearchWords(title, artist),
  match_key: songMatchKey(title, artist),
});

/**
 * The query word to ask Firestore for: the longest one (the rarest, so the
 * fewest documents), cut to what search_words stores. Null below 2 letters.
 */
export const pickLookupWord = (queryWords: string[]): string | null => {
  const longest = queryWords.reduce<string | null>(
    (best, word) => (!best || word.length > best.length ? word : best),
    null
  );
  if (!longest || longest.length < SEARCH_PREFIX_MIN) return null;
  return longest.slice(0, SEARCH_PREFIX_MAX);
};

/**
 * Every query word starts some word of the song's title or artist — or sits
 * inside a CJK one — in any order.
 */
export const matchesQueryWords = (title: string, artist: string, queryWords: string[]) => {
  const songWords = [...nameWords(title), ...nameWords(artist)];
  return queryWords.every((q) =>
    songWords.some((word) => word.startsWith(q) || (CJK.test(word) && word.includes(q)))
  );
};
