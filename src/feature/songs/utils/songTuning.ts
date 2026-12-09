import {
  GUITAR_TUNINGS,
  type GuitarTuningPreset,
  SEVEN_STRING_TUNINGS,
} from "utils/audio/tunings";

/**
 * Song tunings: what a song is played in, guitar only (six- and seven-string).
 *
 * Two layers. Each player may set their own tuning for a song (kept in their
 * song progress). Players can also vote on what the song itself is in; the
 * song's shared tuning comes from those votes. A player who set nothing sees
 * the shared tuning. A song nobody voted on has no tuning at all — it is
 * never assumed to be standard.
 */

export const SONG_TUNING_OPTIONS: readonly GuitarTuningPreset[] = [
  ...GUITAR_TUNINGS,
  ...SEVEN_STRING_TUNINGS,
];

export const isSongTuningId = (value: unknown): value is string =>
  typeof value === "string" && SONG_TUNING_OPTIONS.some((t) => t.id === value);

export const getSongTuningPreset = (id: string | null | undefined): GuitarTuningPreset =>
  SONG_TUNING_OPTIONS.find((t) => t.id === id) ?? GUITAR_TUNINGS[0];

/** "Drop D"; seven-string presets say so, since both lists have a "Standard". */
export const songTuningLabel = (id: string | null | undefined): string => {
  const preset = getSongTuningPreset(id);
  return preset.stringCount === 7 ? `${preset.name} (7)` : preset.name;
};

/** Votes per tuning id; ids with no votes left are dropped. */
export type SongTuningVotes = Record<string, number>;

/** What `/api/songs/tuning` answers after a vote: the song's new shared tuning and votes. */
export interface SongTuningVoteResponse {
  tuning: string | null;
  tuningVotes: SongTuningVotes;
}

const cleanVotes = (votes: SongTuningVotes | undefined): SongTuningVotes =>
  Object.fromEntries(
    Object.entries(votes ?? {}).filter(([id, count]) => isSongTuningId(id) && count > 0)
  );

/**
 * The song's shared tuning after a change in the votes. The tuning the song
 * has now keeps its place until another one has strictly more votes, so a tie
 * never flips it. With no shared tuning yet (or none of its votes left) the
 * most-voted one takes it; no votes at all leaves the song on the default.
 */
export const resolveSharedTuning = (
  current: string | null | undefined,
  votes: SongTuningVotes | undefined
): string | null => {
  const counts = cleanVotes(votes);
  const ranked = Object.entries(counts).sort(
    ([idA, a], [idB, b]) => b - a || idA.localeCompare(idB)
  );
  if (ranked.length === 0) return null;

  const [leaderId, leaderVotes] = ranked[0];
  const currentVotes = current ? counts[current] ?? 0 : 0;
  if (!current || currentVotes === 0) return leaderId;
  return leaderVotes > currentVotes ? leaderId : current;
};

/** Moves one player's vote from `previous` (if any) to `next`. */
export const moveTuningVote = (
  votes: SongTuningVotes | undefined,
  previous: string | null | undefined,
  next: string
): SongTuningVotes => {
  const counts = { ...cleanVotes(votes) };
  if (previous === next) return counts;
  if (previous && counts[previous]) counts[previous] -= 1;
  counts[next] = (counts[next] ?? 0) + 1;
  return cleanVotes(counts);
};

/** The song's shared tuning; null while nobody voted. */
export const getSharedSongTuning = (song: { tuning?: string | null }): string | null => {
  const shared = song.tuning;
  return isSongTuningId(shared) ? shared : null;
};

/** What this player plays the song in: their own pick, else the shared tuning, else unknown (null). */
export const getEffectiveSongTuning = (
  song: { tuning?: string | null },
  progress: { tuningId?: string | null } | null | undefined
): string | null => {
  const own = progress?.tuningId;
  return isSongTuningId(own) ? own : getSharedSongTuning(song);
};
