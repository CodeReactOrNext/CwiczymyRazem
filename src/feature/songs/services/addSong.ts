import { firebaseAddSongsLog } from "feature/logs/services/addSongsLog.service";
import { enrichSong } from "feature/songs/services/enrichment.service";
import type { Song } from "feature/songs/types/songs.type";
import { songMatchKey, songSearchFields } from "feature/songs/utils/songSearchFields";
import { addDoc, collection, getDocs, limit, query, Timestamp, where } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

/**
 * Thrown by addSong when the library already has this title by this artist.
 * Carries the library copy, so a caller can use it instead of failing.
 */
export class SongAlreadyExistsError extends Error {
  readonly song: Song;

  constructor(song: Song) {
    // Callers still match on the message, which predates this class.
    super("song_already_exists");
    this.name = "SongAlreadyExistsError";
    this.song = song;
  }
}

const firstSong = async (
  field: string,
  value: string,
  ...more: [string, string][]
): Promise<Song | null> => {
  const snapshot = await getDocs(
    query(
      collection(db, "songs"),
      where(field, "==", value),
      ...more.map(([f, v]) => where(f, "==", v)),
      limit(1)
    )
  );
  const found = snapshot.docs[0];
  return found ? ({ id: found.id, ...found.data() } as Song) : null;
};

/**
 * The library song this title and artist already are, if any. Two checks:
 * the same spelling ignoring case (works for every song), and the same
 * match_key — "Enter Sandman - Remastered", "enter sandman*" — which only
 * finds songs that have match_key (all of them once the backfill has run).
 */
export const findSongByTitleArtist = async (
  title: string,
  artist: string
): Promise<Song | null> => {
  const matchKey = songMatchKey(title, artist);
  // A title of only brackets or symbols leaves nothing to compare on.
  const hasMatchKey = matchKey.split("|").every(Boolean);
  const [sameSpelling, sameSong] = await Promise.all([
    firstSong(
      "title_lowercase",
      title.trim().toLowerCase(),
      ["artist_lowercase", artist.trim().toLowerCase()]
    ),
    hasMatchKey ? firstSong("match_key", matchKey) : Promise.resolve(null),
  ]);
  return sameSpelling ?? sameSong;
};

interface SpotifyMeta {
  coverUrl?: string | null;
  spotifyId?: string | null;
}

export const addSong = async (
  title: string,
  artist: string,
  userId: string,
  avatarUrl: string | undefined,
  difficulty_rate: number | undefined,
  tablature?: any[],
  spotifyMeta?: SpotifyMeta
) => {
  try {
    const cleanTitle = title.trim();
    const cleanArtist = artist.trim();

    const existing = await findSongByTitleArtist(cleanTitle, cleanArtist);
    if (existing) {
      throw new SongAlreadyExistsError(existing);
    }

    const songsRef = collection(db, "songs");
    const newSong = {
      title: cleanTitle,
      artist: cleanArtist,
      title_lowercase: cleanTitle.toLowerCase(),
      artist_lowercase: cleanArtist.toLowerCase(),
      createdAt: Timestamp.now(),
      createdBy: userId,
      difficulties: [],
      avgDifficulty: 0,
      tier: "?",
      // Picking a Spotify suggestion gives us verified cover art and a
      // spotifyId immediately, instead of waiting for background enrichment.
      isVerified: !!spotifyMeta?.spotifyId,
      coverUrl: spotifyMeta?.coverUrl || null,
      spotifyId: spotifyMeta?.spotifyId || null,
      tablature: tablature || null,
      ...songSearchFields(cleanTitle, cleanArtist),
    };

    const docRef = await addDoc(songsRef, newSong);
    firebaseAddSongsLog(
      userId,
      new Date().toISOString(),
      cleanTitle,
      cleanArtist,
      "added",
      avatarUrl,
      difficulty_rate,
      docRef.id
    );
    return docRef.id;
  } catch (error) {
    if (!(error instanceof SongAlreadyExistsError)) {
      console.error("Error adding song:", error);
    }
    throw error;
  }
};

/**
 * The library song for this title and artist: the existing copy when there is
 * one, otherwise a new one (with genres and a cover filled in the background).
 * Picking a search result for a song the library already has is not an error
 * for the player — they just want that song.
 */
export const createOrGetSong = async (
  title: string,
  artist: string,
  userId: string,
  avatarUrl: string | undefined,
  spotifyMeta?: SpotifyMeta
): Promise<{ song: Song; created: boolean }> => {
  try {
    const id = await addSong(title, artist, userId, avatarUrl, undefined, undefined, spotifyMeta);
    enrichSong(id, artist.trim(), title.trim()).catch((error) => {
      console.error("Background enrichment failed:", error);
    });
    return {
      created: true,
      song: {
        id,
        title: title.trim(),
        artist: artist.trim(),
        difficulties: [],
        createdAt: Timestamp.now(),
        createdBy: userId,
        avgDifficulty: 0,
        tier: "?",
        ...(spotifyMeta?.coverUrl ? { coverUrl: spotifyMeta.coverUrl } : {}),
        ...(spotifyMeta?.spotifyId ? { spotifyId: spotifyMeta.spotifyId } : {}),
      },
    };
  } catch (error) {
    if (error instanceof SongAlreadyExistsError) {
      return { song: error.song, created: false };
    }
    throw error;
  }
};
