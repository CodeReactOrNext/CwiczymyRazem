import type { TempoAnchor } from "feature/backingTrack/utils/tempoMap";
import type { Timestamp } from "firebase/firestore";

/** How many songs make up one monthly board. */
export const CHALLENGE_SONG_COUNT = 5;

/** Reward for a single accepted challenge recording. */
export const POINTS_PER_SUBMISSION = 50;
export const FAME_PER_SUBMISSION = 200;
/** Extra fame once every song on the board has a recording. */
export const FAME_CLEAR_BONUS = 500;

/** How many nominations one player may back per voting cycle. */
export const VOTES_PER_USER = 5;

export type ChallengeStatus = "active" | "archived";

/**
 * Song snapshot embedded in the challenge doc — same trade-off as playlists:
 * the board renders from a single read, anything interactive refetches by id.
 */
export interface ChallengeSong {
  songId: string;
  title: string;
  artist: string;
  coverUrl?: string;
  tier?: string;
  avgDifficulty?: number;
  /** Votes the song carried when the board was drawn — its mandate. */
  votes: number;
  /**
   * Set by the admin when the song can be played along to: a backing on
   * YouTube and one exact Guitar Pro file each player downloads from Ultimate
   * Guitar. Neither the audio nor the tab is ever stored here — only the links
   * and what it takes to recognise the file and line it up with the video.
   */
  playAlong?: ChallengePlayAlong;
}

/**
 * How one board song is played along to. Written only by the admin API, read by
 * everyone with the board.
 */
export interface ChallengePlayAlong {
  /** The backing on YouTube — an 11-character video id. */
  youtubeId: string;
  /** The Ultimate Guitar page the player downloads the Guitar Pro file from. */
  tabUrl: string;
  /** Which track of the file is played, and its name for the dialog. */
  trackIndex: number;
  trackName: string;
  /** Fingerprint of that track's notes — see utils/tabFingerprint. */
  fingerprint: string;
  barCount: number;
  /** Where the tab's beat 0 sits in the video, in ms. */
  offsetMs: number;
  /**
   * Tempo the video runs at. The run is locked to it, so the video always
   * plays at its natural speed — YouTube cannot be nudged by fractions.
   */
  bpm: number;
  /** One pass of the tab along the video, in seconds — a run must last about this long. */
  durationSec: number;
  /**
   * Bars pinned to the moments they happen in the video, from the tab sync
   * tool — for a band that didn't play to a click. Without them the video is
   * taken as steady at `bpm` from `offsetMs` on.
   */
  tempoAnchors?: TempoAnchor[];
  updatedAt: number;
  /**
   * Filled in but not synced yet (the start in the video still needs the
   * admin's ear). Players don't see it; the owner can still play it on trial.
   */
  draft?: boolean;
}

/**
 * A player's play-along results on one board song: `challengePlayAlongRuns/
 * {challengeId}__{userId}__{songId}`. Written by the server only.
 */
export interface ChallengePlayAlongRun {
  challengeId: string;
  songId: string;
  userId: string;
  userName: string;
  userAvatarUrl: string | null;
  /** Accuracy 0–100, one decimal. */
  bestAccuracy: number;
  lastAccuracy: number;
  runs: number;
  /** Epoch ms. */
  bestAt: number;
  lastAt: number;
}

export interface Challenge {
  /** `YYYY-MM` — the month the board is live. */
  id: string;
  title: string;
  status: ChallengeStatus;
  songs: ChallengeSong[];
  startsAt: Timestamp;
  endsAt: Timestamp;
  /** Denormalised counters, maintained on submit. */
  submissionCount: number;
  finisherCount: number;
  createdAt: Timestamp;
}

export interface ChallengeSubmission {
  /** `${challengeId}__${userId}__${songId}` — one per song per player. */
  id: string;
  challengeId: string;
  songId: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string | null;
  /** The recording this points at — opens in the shared recording modal. */
  recordingId: string;
  videoUrl: string;
  title: string;
  createdAt: Timestamp;
}

export interface ChallengeVoter {
  id: string;
  name: string;
  avatar?: string | null;
}

export interface ChallengeNomination {
  /** `${challengeId}__${songId}` — one nomination per song per cycle. */
  id: string;
  /** The challenge (month) this nomination is running for. */
  challengeId: string;
  songId: string;
  title: string;
  artist: string;
  coverUrl?: string;
  tier?: string;
  avgDifficulty?: number;
  nominatedBy: string;
  nominatedByName: string;
  voteCount: number;
  /** In the order they voted. Votes cast before 2026-12-10 carry no avatar. */
  voters: ChallengeVoter[];
  createdAt: Timestamp;
  /** How many consecutive months this song didn't make the board. Increments each month it's not in top 5. Auto-cleaned at 3. */
  monthsWithoutBoardEntry?: number;
}

export const submissionDocId = (
  challengeId: string,
  userId: string,
  songId: string,
) => `${challengeId}__${userId}__${songId}`;

export const nominationDocId = (challengeId: string, songId: string) =>
  `${challengeId}__${songId}`;

export const PLAY_ALONG_RUNS_COLLECTION = "challengePlayAlongRuns";

export const playAlongRunDocId = (
  challengeId: string,
  userId: string,
  songId: string,
) => `${challengeId}__${userId}__${songId}`;
