import type { QueryClient } from "@tanstack/react-query";
import {
  ensureCurrentChallenge,
  getChallenge,
  invalidateChallengeCaches,
} from "feature/challenges/services/challenges.service";
import type { Challenge } from "feature/challenges/types/challenge.types";
import { currentChallengeId } from "feature/challenges/utils/challengeMonth";

const STALE_TIME = 60 * 1000;

/**
 * The live board's query. Drawing it is the backend's job, so the first read of
 * a new month asks for the roll-over before fetching. Shared by the /challenges
 * page and the quest check below, so both sit on one cache entry.
 */
export const currentChallengeQueryOptions = (
  challengeId: string = currentChallengeId(),
) => ({
  queryKey: ["challenge", challengeId] as const,
  queryFn: async (): Promise<Challenge | null> => {
    const existing = await getChallenge(challengeId);
    if (existing) return existing;
    await ensureCurrentChallenge();
    invalidateChallengeCaches();
    return getChallenge(challengeId);
  },
  staleTime: STALE_TIME,
});

/** Whether any of `songIds` is on `challenge`'s board. */
export const includesChallengeSong = (
  challenge: Pick<Challenge, "songs"> | null | undefined,
  songIds: readonly string[],
): boolean =>
  !!challenge?.songs?.some((song) => songIds.includes(song.songId));

/**
 * Whether a practice of `songIds` counts for "Practice this month's Challenge
 * song" — on whatever route the song was practiced (tab session, song timer,
 * manual log). Reads the board from the query cache, or once when this visit
 * hasn't loaded it. Never throws: a board it can't read just doesn't count.
 */
export const playedChallengeSong = async (
  queryClient: QueryClient,
  songIds: readonly string[],
): Promise<boolean> => {
  if (songIds.length === 0) return false;
  try {
    const challenge = await queryClient.fetchQuery(
      currentChallengeQueryOptions(),
    );
    return includesChallengeSong(challenge, songIds);
  } catch {
    return false;
  }
};
