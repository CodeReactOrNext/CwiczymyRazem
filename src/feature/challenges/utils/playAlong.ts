import type {
  ChallengePlayAlong,
  ChallengePlayAlongRun,
} from "feature/challenges/types/challenge.types";
import { cleanTempoAnchors, EARLIEST_START_MS } from "feature/challenges/utils/playAlongSync";
import { extractVideoId } from "feature/songs/utils/youtube.utils";

/**
 * The rules of a play-along run, shared by the session that sends it and the
 * server that keeps it. Pure, so both sides judge a run the same way.
 */

/** A run must cover this share of one pass of the tab — a run cut short is no attempt. */
export const PLAY_ALONG_MIN_RUN_SHARE = 0.9;
/** Runs are played at the video's own tempo; this much rounding is forgiven. */
export const PLAY_ALONG_BPM_TOLERANCE = 0.5;

export type PlayAlongRejection = "fingerprint" | "too_short" | "accuracy" | "tempo";

export interface PlayAlongRunInput {
  accuracy: number;
  runMs: number;
  fingerprint: string;
  /** The slowest tempo the run scored at. */
  bpm: number;
}

/** Why a run does not count, or null when it does. */
export const judgePlayAlongRun = (
  run: PlayAlongRunInput,
  playAlong: Pick<ChallengePlayAlong, "fingerprint" | "bpm" | "durationSec">,
): PlayAlongRejection | null => {
  if (run.fingerprint !== playAlong.fingerprint) return "fingerprint";
  if (!Number.isFinite(run.accuracy) || run.accuracy < 0 || run.accuracy > 100) return "accuracy";
  if (!Number.isFinite(run.bpm) || Math.abs(run.bpm - playAlong.bpm) > PLAY_ALONG_BPM_TOLERANCE) return "tempo";
  if (!Number.isFinite(run.runMs) || run.runMs < playAlong.durationSec * 1000 * PLAY_ALONG_MIN_RUN_SHARE) return "too_short";
  return null;
};

export const roundAccuracy = (accuracy: number): number => Math.round(accuracy * 10) / 10;

/** The player's standing after one more counted run. */
export const mergePlayAlongRun = (
  existing: ChallengePlayAlongRun | null,
  run: Pick<ChallengePlayAlongRun, "challengeId" | "songId" | "userId" | "userName" | "userAvatarUrl">,
  accuracy: number,
  now: number,
): ChallengePlayAlongRun => {
  const rounded = roundAccuracy(accuracy);
  const isBest = !existing || rounded > existing.bestAccuracy;
  return {
    ...run,
    bestAccuracy: isBest ? rounded : existing.bestAccuracy,
    bestAt: isBest ? now : existing.bestAt,
    lastAccuracy: rounded,
    lastAt: now,
    runs: (existing?.runs ?? 0) + 1,
  };
};

/** Best first; on a tie, whoever got there first. */
export const rankPlayAlongRuns = <T extends Pick<ChallengePlayAlongRun, "bestAccuracy" | "bestAt">>(
  runs: readonly T[],
): T[] => [...runs].sort((a, b) => b.bestAccuracy - a.bestAccuracy || a.bestAt - b.bestAt);

export const youtubeIdFromLink = (link: string): string | null => {
  const trimmed = link.trim();
  if (/^[\w-]{11}$/.test(trimmed)) return trimmed;
  const id = extractVideoId(trimmed);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

/** A tab page on Ultimate Guitar — the only place a challenge links a file to. */
export const isUltimateGuitarTabUrl = (link: string): boolean =>
  /^https:\/\/(www\.|tabs\.)?ultimate-guitar\.com\/(tab|pro)\/\S+$/i.test(link.trim());

/** A play-along players can see and play — set up, and not a draft. */
export const isPlayAlongReady = (
  playAlong: ChallengePlayAlong | undefined,
): playAlong is ChallengePlayAlong => !!playAlong && !playAlong.draft;

/** Everything the admin API needs to accept a play-along, checked the same way on both sides. */
export const validatePlayAlong = (value: Partial<ChallengePlayAlong>): string | null => {
  if (!value.youtubeId || !/^[\w-]{11}$/.test(value.youtubeId)) return "YouTube link is missing or invalid";
  if (!value.tabUrl || !isUltimateGuitarTabUrl(value.tabUrl)) return "Ultimate Guitar link is missing or invalid";
  if (!value.fingerprint || !/^[0-9a-f]{16}$/.test(value.fingerprint)) return "Drop the Guitar Pro file first";
  if (!Number.isInteger(value.trackIndex) || (value.trackIndex ?? -1) < 0) return "Pick a track";
  if (!value.trackName) return "Pick a track";
  if (!Number.isInteger(value.barCount) || (value.barCount ?? 0) <= 0) return "The tab has no bars";
  if (!Number.isFinite(value.offsetMs) || value.offsetMs! < EARLIEST_START_MS) return "Set where the tab starts in the video";
  if (!Number.isFinite(value.bpm) || (value.bpm ?? 0) < 20 || (value.bpm ?? 0) > 400) return "Tempo must be between 20 and 400";
  if (!Number.isFinite(value.durationSec) || (value.durationSec ?? 0) <= 0) return "The tab has no length";
  if (value.tempoAnchors !== undefined && !cleanTempoAnchors(value.tempoAnchors)) return "The sync from the tool is broken";
  return null;
};

/**
 * Where the tab's beat 0 sits in the video, from the admin tapping along with
 * its first beats: tap `i` should land `i` beats after it, so each tap is one
 * estimate and their mean evens out a nervous finger. Never below 0.
 */
export const offsetFromTaps = (tapsSec: readonly number[], bpm: number): number | null => {
  if (tapsSec.length === 0 || !(bpm > 0)) return null;
  const beatMs = 60000 / bpm;
  const estimates = tapsSec.map((tap, index) => tap * 1000 - index * beatMs);
  const mean = estimates.reduce((sum, value) => sum + value, 0) / estimates.length;
  return Math.max(0, Math.round(mean));
};

/** One pass of the tab at a new tempo, from its length at the old one. */
export const rescaleDuration = (durationSec: number, fromBpm: number, toBpm: number): number =>
  fromBpm > 0 && toBpm > 0 ? (durationSec * fromBpm) / toBpm : durationSec;

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Every run of a board as CSV, best first within each song. */
export const playAlongRunsToCsv = (
  runs: readonly ChallengePlayAlongRun[],
  songTitle: (songId: string) => string,
): string => {
  const header = ["Player", "Song", "Best %", "Last %", "Runs", "Best at", "Last run", "User id"];
  const rows = [...runs]
    .sort((a, b) => songTitle(a.songId).localeCompare(songTitle(b.songId)) || b.bestAccuracy - a.bestAccuracy)
    .map((run) => [
      run.userName,
      songTitle(run.songId),
      run.bestAccuracy,
      run.lastAccuracy,
      run.runs,
      new Date(run.bestAt).toISOString(),
      new Date(run.lastAt).toISOString(),
      run.userId,
    ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
};
