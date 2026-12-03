import { DUEL_CATEGORIES } from "feature/duels/data/duelCategories";
import { duelCategoryPool, getDuelExercise } from "feature/duels/data/duelPool";
import { DUELS_REAL_DUEL } from "feature/landing/data/duels";

export interface DuelsPageProps {
  /** The real duel's exercise, as the library names it. */
  realDuelExercise: string;
  /** A handful of pool titles for the hero's draw to flick through. */
  drawReel: string[];
}

/**
 * The hero's real duel and a few pool titles for its draw, read from the
 * library at build time.
 */
export const buildDuelsProps = (): DuelsPageProps => {
  const real = getDuelExercise(DUELS_REAL_DUEL.exerciseId);
  if (!real) {
    throw new Error(
      `Duels landing: "${DUELS_REAL_DUEL.exerciseId}" is not in the library`,
    );
  }

  // A title from each group in turn, the first and then the middle one, so the
  // reel crosses every group instead of running through the finger drills.
  const groups = DUEL_CATEGORIES.map((category) => duelCategoryPool(category));
  const titles = [0, 0.5].flatMap((at) =>
    groups.map((group) => group[Math.floor(at * group.length)]?.title),
  );
  const drawReel = [...new Set(titles)]
    .filter((title): title is string => !!title && title !== real.title)
    .slice(0, 7);

  return { realDuelExercise: real.title, drawReel };
};
