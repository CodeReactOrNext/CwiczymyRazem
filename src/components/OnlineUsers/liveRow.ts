/** Faces the row has ever had room for, when they are stacked over each other. */
export const MAX_LIVE_FACES = 8;

/** Practicing players who still get space of their own, so each one's Motivate key has room. */
export const MAX_SPACED_PRACTICING = 4;

/** Practicing players whose nick and exercise can stand beside their face. */
export const MAX_NAMED_PRACTICING = 2;

/**
 * The screens with room to say who plays what, or `null` when the row never has any. On the page it
 * shares its line with the community cells, and each name takes as much as half of one; the drawer
 * has no cells, but is never wide enough for a second name. Phones keep the faces.
 */
export const liveNamesQuery = (
  practicing: number,
  contained: boolean,
): string | null => {
  if (practicing < 1 || practicing > MAX_NAMED_PRACTICING) return null;
  if (contained) return practicing === 1 ? "(min-width: 640px)" : null;
  return practicing === 1 ? "(min-width: 1400px)" : "(min-width: 1680px)";
};

export interface LiveRowLayout {
  shownPracticing: number;
  /** Too many practicing to stand apart on a phone — they overlap, like the online ones. */
  isPracticingStacked: boolean;
  shownOnline: number;
}

/**
 * How many faces each half of the live row shows. The row keeps to one line about as wide as the
 * single stack it replaced, so the more players practice, the fewer idle faces stand beside them —
 * the rest of those are in the count above. Names beside the practicing ones cost faces too.
 */
export const layoutLiveRow = (
  practicing: number,
  online: number,
  isNamed = false,
): LiveRowLayout => {
  const isPracticingStacked = practicing > MAX_SPACED_PRACTICING;
  const shownPracticing = Math.min(practicing, MAX_LIVE_FACES);
  const roomForOnline = isPracticingStacked
    ? 1
    : isNamed
      ? 5 - shownPracticing
      : Math.max(2, MAX_LIVE_FACES - 2 * shownPracticing);

  return {
    shownPracticing,
    isPracticingStacked,
    shownOnline: Math.min(online, roomForOnline),
  };
};
