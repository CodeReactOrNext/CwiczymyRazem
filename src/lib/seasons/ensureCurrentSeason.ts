import { buildSeasonData } from "feature/leadboard/services/getCurrentSeason";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * The id of the running season, opening its document first if nobody has yet
 * this month — the season crons read its `endDate`. The server-side twin of
 * `getCurrentSeason`, on the Admin SDK: the route that calls it has no
 * Firebase sign-in, and the rules don't let a signed-out caller read seasons.
 */
export const ensureCurrentSeason = async (now = new Date()): Promise<string> => {
  const season = buildSeasonData(now);
  const ref = firestore.collection("seasons").doc(season.seasonId);
  if (!(await ref.get()).exists) {
    // Two reports racing past the check both try to create it; the loser's
    // "already exists" means the season is there, which is all we need.
    await ref.create(season).catch((error: { code?: number }) => {
      if (error?.code !== 6) throw error; // 6 = ALREADY_EXISTS
    });
  }
  return season.seasonId;
};
