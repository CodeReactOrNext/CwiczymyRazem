import type {
  ChallengePlayAlongRun,
  ChallengeSong,
  ChallengeSubmission,
} from "feature/challenges/types/challenge.types";

/**
 * The two rankings of a board, one row per player. They never mix: recordings
 * are what pays, play-along runs are their own contest.
 */

interface StandingPlayer {
  userId: string;
  userName: string;
  userAvatarUrl: string | null;
}

export interface RecordingStanding extends StandingPlayer {
  /** The player's recording on each board song, by song id. */
  recordings: Map<string, ChallengeSubmission>;
}

export interface PlayAlongStanding extends StandingPlayer {
  /** The player's run on each board song, by song id. */
  runs: Map<string, ChallengePlayAlongRun>;
}

type BoardSongs = readonly Pick<ChallengeSong, "songId">[];

/** A recording still waiting for its server timestamp is the newest one there is. */
const recordedAt = (submission: ChallengeSubmission): number =>
  submission.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER;

/** Groups a board's entries by player; the name and picture come from the newest one. */
const groupByPlayer = <
  T extends { songId: string; userId: string; userName: string; userAvatarUrl?: string | null },
>(
  entries: readonly T[],
  songs: BoardSongs,
  at: (entry: T) => number,
) => {
  const onBoard = new Set(songs.map((song) => song.songId));
  const players = new Map<string, { newest: T; lastAt: number; bySong: Map<string, T> }>();
  for (const entry of entries) {
    if (!onBoard.has(entry.songId)) continue;
    const entryAt = at(entry);
    const player = players.get(entry.userId);
    if (!player) {
      players.set(entry.userId, {
        newest: entry,
        lastAt: entryAt,
        bySong: new Map([[entry.songId, entry]]),
      });
      continue;
    }
    player.bySong.set(entry.songId, entry);
    if (entryAt > player.lastAt) {
      player.newest = entry;
      player.lastAt = entryAt;
    }
  }
  return [...players.values()];
};

const playerOf = (entry: {
  userId: string;
  userName: string;
  userAvatarUrl?: string | null;
}): StandingPlayer => ({
  userId: entry.userId,
  userName: entry.userName,
  userAvatarUrl: entry.userAvatarUrl ?? null,
});

/** Most songs recorded first; on a tie, whoever got to that number first. */
export const rankByRecordings = (
  submissions: readonly ChallengeSubmission[],
  songs: BoardSongs,
): RecordingStanding[] =>
  groupByPlayer(submissions, songs, recordedAt)
    .sort((a, b) => b.bySong.size - a.bySong.size || a.lastAt - b.lastAt)
    .map(({ newest, bySong }) => ({ ...playerOf(newest), recordings: bySong }));

/**
 * Best accuracies added up across the board, so both playing more songs and
 * playing them cleaner moves a player up; on a tie, whoever got there first.
 */
export const rankByPlayAlong = (
  runs: readonly ChallengePlayAlongRun[],
  songs: BoardSongs,
): PlayAlongStanding[] =>
  groupByPlayer(runs, songs, (run) => run.bestAt)
    .map((player) => ({
      ...player,
      // Whole tenths: adding 0.1-step floats would tell equal totals apart.
      total: [...player.bySong.values()].reduce(
        (sum, run) => sum + Math.round(run.bestAccuracy * 10),
        0,
      ),
    }))
    .sort((a, b) => b.total - a.total || a.lastAt - b.lastAt)
    .map(({ newest, bySong }) => ({ ...playerOf(newest), runs: bySong }));
