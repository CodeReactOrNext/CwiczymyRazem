import type { Timestamp } from "firebase/firestore";

export interface UserSongLists {
  wantToLearn: string[];
  learning: string[];
  learned: string[];
  lastUpdated: Timestamp;
}

interface SongDifficulty {
  userId: string;
  rating: number;
  date: Timestamp;
}

export type SongStatus = "wantToLearn" | "learning" | "learned";

/** Parts of a song a user can mark as playable: the riff/fragment, the solo, or the whole song. */
export type SongPart = "riff" | "solo" | "wholeSong";

/**
 * Which guitar part of a song the player practises: lead, rhythm or bass.
 * Each one keeps its own play time, sessions, part marks and
 * section mastery; the song-level figures stay the sum of all of them.
 */
export type SongArrangement = "lead" | "rhythm" | "bass";

export interface Song {
  id: string;
  title: string;
  artist: string;
  difficulties: SongDifficulty[];
  createdAt: Timestamp;
  createdBy: string;
  coverUrl?: string;
  coverAttempted?: boolean;
  isVerified?: boolean;
  genres?: string[];
  popularity?: number;
  practicingUsers?: string[];
  search_string?: string;
  avgDifficulty?: number;
  title_lowercase?: string;
  artist_lowercase?: string;
  /** Words of title and artist with their beginnings, for array-contains search (utils/songSearchFields). */
  search_words?: string[];
  /** One spelling for every version of the track, for duplicate checks (utils/songSearchFields). */
  match_key?: string;
  tier?: string;
  spotifyId?: string;
  /** Recording length from Spotify, written by the backend (`/api/songs/durations`). */
  durationMs?: number;
  /** Set once Spotify was asked for the length, found or not. */
  durationLookedUp?: boolean;
  masteryProgress?: number;
  totalSections?: number;
  /** The tuning most players voted the song is in (feature/songs/utils/songTuning). Unset = standard. Written by `/api/songs/tuning`. */
  tuning?: string;
  /** Votes per tuning id behind `tuning`. Written by `/api/songs/tuning`. */
  tuningVotes?: Record<string, number>;
}

interface UserSongStatus {
  userId: string;
  songId: string;
  status: SongStatus;
  updatedAt: Timestamp;
}