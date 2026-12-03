import { RARITY_RANK } from "feature/arsenal/components/RarityProgress";
import type { GuitarRarity } from "feature/arsenal/types/arsenal.types";
import type { FirebaseLogsSongsStatuses } from "feature/logs/types/logs.type";
import {
  type AnyFirebaseLog,
  isFirebaseLogsCaseOpen,
  isFirebaseLogsDailyQuest,
  isFirebaseLogsGoalCreated,
  isFirebaseLogsSongs,
} from "feature/logs/utils/groupConsecutiveLogs";

/**
 * The lowest rarity a case drop needs to reach the Activity feed. Everything below is opened every
 * few minutes and only pushed real activity down the feed.
 */
export const FEED_DROP_RARITY: GuitarRarity = "Epic";

/** Is a drop of this rarity worth a feed row? Unknown rarities are not. */
export const isFeedWorthyDrop = (rarity: string | null | undefined): boolean => {
  const rank = rarity ? RARITY_RANK[rarity as GuitarRarity] : undefined;
  return rank !== undefined && rank >= RARITY_RANK[FEED_DROP_RARITY];
};

/** Song-list chores — a click in a list, not playing. */
const HIDDEN_SONG_STATUSES: ReadonlySet<FirebaseLogsSongsStatuses> = new Set([
  "wantToLearn",
  "added",
  "difficulty_rate",
]);

/** Does a song status change get a feed row? */
export const isFeedSongStatus = (status: FirebaseLogsSongsStatuses): boolean =>
  !HIDDEN_SONG_STATUSES.has(status);

/**
 * Logs the Activity feed leaves out: the ones that took a click rather than playing. Most of them
 * are no longer written at all; this hides the ones written before, and daily quests, which are
 * still written because guild quests count them.
 *
 * Every place that groups the feed — the feed itself, the pick targets, the Motivate route
 * rebuilding a row — must drop the same logs before grouping. Otherwise a hidden log between two
 * of a player's sessions splits the row on one side only, and the reaction and its Fame land on a
 * row the feed doesn't show.
 */
export const isHiddenFromFeed = (log: AnyFirebaseLog): boolean => {
  if (isFirebaseLogsCaseOpen(log)) return !isFeedWorthyDrop(log.itemRarity);
  if (isFirebaseLogsSongs(log)) return !isFeedSongStatus(log.status);
  return isFirebaseLogsDailyQuest(log) || isFirebaseLogsGoalCreated(log);
};
