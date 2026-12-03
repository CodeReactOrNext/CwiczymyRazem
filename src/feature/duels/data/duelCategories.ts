/**
 * The groups a duel can be drawn from — what a player picks before joining.
 *
 * Kept apart from `duelPool` on purpose: the pool pulls in the whole exercise
 * catalogue, and these few helpers are needed by the rules (and through them
 * the public duels landing), which must stay light.
 */
export const DUEL_CATEGORIES = [
  "fingers",
  "picking",
  "riffs",
  "fretboard",
  "ear",
] as const;

export type DuelCategory = (typeof DUEL_CATEGORIES)[number];

/** The groups scored by the mic — the drills. The other two are answered by clicking. */
export const MIC_DUEL_CATEGORIES: readonly DuelCategory[] = [
  "fingers",
  "picking",
  "riffs",
];

export const duelCategoryNeedsMic = (category: DuelCategory): boolean =>
  MIC_DUEL_CATEGORIES.includes(category);

const isDuelCategory = (value: unknown): value is DuelCategory =>
  typeof value === "string" &&
  (DUEL_CATEGORIES as readonly string[]).includes(value);

/**
 * A player's pick, cleaned: known groups only, each once, in the pool's
 * order. Nothing usable — an old ticket from before the groups, or a request
 * that sent rubbish — means every group, which is what duels were before.
 */
export const normalizeDuelCategories = (input: unknown): DuelCategory[] => {
  const picked = new Set(
    Array.isArray(input) ? input.filter(isDuelCategory) : [],
  );
  const ordered = DUEL_CATEGORIES.filter((category) => picked.has(category));
  return ordered.length > 0 ? ordered : [...DUEL_CATEGORIES];
};

/** The groups two picks have in common — empty when the two can't be paired. */
export const sharedDuelCategories = (
  a: unknown,
  b: unknown,
): DuelCategory[] => {
  const theirs = new Set(normalizeDuelCategories(b));
  return normalizeDuelCategories(a).filter((category) => theirs.has(category));
};

export const isEveryDuelCategory = (
  categories: readonly DuelCategory[],
): boolean =>
  DUEL_CATEGORIES.every((category) => categories.includes(category));
