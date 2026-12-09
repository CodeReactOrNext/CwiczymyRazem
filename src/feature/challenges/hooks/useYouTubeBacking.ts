import { beatsSinceStart } from "feature/backingTrack/utils/backingSync";
import type { RecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";

/**
 * The parts of the YouTube player this needs. react-youtube hands over a
 * wrapper whose calls may return promises, so every read is awaited.
 */
export interface YouTubeBackingPlayer {
  playVideo(): unknown;
  pauseVideo(): unknown;
  seekTo(seconds: number, allowSeekAhead: boolean): unknown;
  getCurrentTime(): number | Promise<number>;
  getPlayerState(): number | Promise<number>;
  setPlaybackRate(rate: number): unknown;
  /** 0–100. */
  setVolume?(volume: number): unknown;
  getDuration?(): number | Promise<number>;
  /** The player's iframe; null once the player has been destroyed. */
  getIframe?(): HTMLIFrameElement | null;
}

/**
 * Whether the player still has its iframe. react-youtube destroys and rebuilds
 * players (React's double mount in development, a new video), a destroyed one
 * can still report ready, and every call on it throws inside YouTube's API.
 */
export const isYouTubePlayerAlive = (
  player: YouTubeBackingPlayer | null | undefined,
): player is YouTubeBackingPlayer => {
  if (!player) return false;
  try {
    if (!player.getIframe) return true;
    return !!player.getIframe()?.isConnected;
  } catch {
    return false;
  }
};

/** One command to the player — skipped on a dead one, dropped if it fails anyway. */
export const sendToYouTube = (
  player: YouTubeBackingPlayer | null | undefined,
  command: (alive: YouTubeBackingPlayer) => unknown,
): void => {
  if (!isYouTubePlayerAlive(player)) return;
  try {
    const result = command(player);
    if (result instanceof Promise) result.catch(() => undefined);
  } catch {
    // The iframe went away between the check and the call.
  }
};

/** One reading from the player, or null when it is gone. */
export const readFromYouTube = async <T>(
  player: YouTubeBackingPlayer | null | undefined,
  read: (alive: YouTubeBackingPlayer) => T | Promise<T>,
): Promise<T | null> => {
  if (!isYouTubePlayerAlive(player)) return null;
  try {
    return await read(player);
  } catch {
    return null;
  }
};

/** What getPlayerState answers (YouTube IFrame API). */
export const YOUTUBE_STATE = { unstarted: -1, playing: 1, paused: 2, buffering: 3 } as const;
/**
 * Readings in a row that have to say "paused" before it counts as the player's
 * own pause: a click on the progress bar passes through it on its way.
 */
const PAUSED_READINGS = 2;

/** How often the video is compared with the tab. */
const CHECK_MS = 250;
/**
 * A YouTube seek rebuffers, so it is the last resort: only past this error, and
 * never twice within the cooldown — a seek that is still settling reads as drift.
 */
export const YOUTUBE_SEEK_THRESHOLD_SEC = 0.12;
const SEEK_COOLDOWN_MS = 2000;

/** Median of the last few drift readings, so one late report doesn't cost a seek. */
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Whether a measured drift is worth a seek — pure, for the tests. */
export const youtubeNeedsSeek = (drifts: number[], msSinceLastSeek: number): boolean =>
  drifts.length >= 3 && Math.abs(median(drifts)) > YOUTUBE_SEEK_THRESHOLD_SEC && msSinceLastSeek > SEEK_COOLDOWN_MS;

/**
 * How long before the first beat a resumed video is set going. playVideo on a
 * paused video takes a moment; started this early it is already playing when
 * the tab moves, and the first check has no reason to seek. Short enough that
 * the bar before the resume point isn't heard over the count-in.
 */
export const YOUTUBE_RESUME_LEAD_SEC = 0.25;

/**
 * What the video does during a count-in, so that the tab's `resumeBeat` (in the
 * map's own beats) meets the first beat after it: where to wait, and how long
 * after the count-in starts to press play.
 *
 * From the top the whole count-in is a pre-roll — what plays is the song's own
 * intro. Mid-song the video waits on the resume point and only leads by a
 * hair: a full pre-roll there plays the previous bar over the clicks.
 */
export const youtubeCountInPlan = (
  tempoMap: Pick<RecordingTempoMap, "secForBeat">,
  resumeBeat: number,
  countInBeats: number,
  effectiveBpm: number,
): { seekToSec: number; playAfterSec: number } => {
  const countInSec = (countInBeats * 60) / effectiveBpm;
  const target = tempoMap.secForBeat(resumeBeat);
  const lead = resumeBeat > 0 ? Math.min(countInSec, YOUTUBE_RESUME_LEAD_SEC) : countInSec;
  // A resume point before the video's 0:00 (bars the band never played) waits at 0.
  const seekToSec = Math.max(0, target - lead);
  return { seekToSec, playAfterSec: Math.max(0, countInSec - target + seekToSec) };
};

interface UseYouTubeBackingOptions {
  player: YouTubeBackingPlayer | null;
  /** The metronome runs — count-in included. */
  isMetronomePlaying: boolean;
  countInRemaining: number;
  /** Count-in over, the tab is moving. */
  isAudioPlaying: boolean;
  startTime: number | null;
  effectiveBpm: number;
  /**
   * The tab's tempo curve, warped beats ↔ score beats. A plain map (offset and
   * tempo) is real time, so the video follows warped beats — a tab's own tempo
   * changes would otherwise put it a beat out at every change. A map synced in
   * the tool is in score beats, the tab having been bent to it.
   */
  tempoRulerRef: MutableRefObject<{ toWarped(beat: number): number; fromWarped(warped: number): number } | null>;
  /** Score beats, as the metronome reports them. */
  getResumeBeat?: () => number;
  tempoMap: RecordingTempoMap;
  /** The video was paused on the video itself. */
  onPaused?: () => void;
}

/**
 * Keeps a YouTube backing under the tab, the way useFileStemsPlayer keeps a
 * recording: the session's clock leads and the video follows. YouTube can't be
 * sped up by a fraction, so a challenge run is locked to the video's own tempo
 * and the video always plays at 1×; drift is answered with a seek, rarely.
 *
 * The video is set going during the count-in (youtubeCountInPlan), early
 * enough to reach the tab's first beat together with the click, instead of
 * starting late and seeking under the first bar.
 */
export function useYouTubeBacking({
  player,
  isMetronomePlaying,
  countInRemaining,
  isAudioPlaying,
  startTime,
  effectiveBpm,
  tempoRulerRef,
  getResumeBeat,
  tempoMap,
  onPaused,
}: UseYouTubeBackingOptions): { driftMsRef: MutableRefObject<number> } {
  const driftMsRef = useRef(0);
  const paramsRef = useRef({ effectiveBpm, tempoMap, getResumeBeat, onPaused });
  useEffect(() => {
    paramsRef.current = { effectiveBpm, tempoMap, getResumeBeat, onPaused };
  }, [effectiveBpm, tempoMap, getResumeBeat, onPaused]);

  // A start moved mid-run (the admin nudging a sync) goes onto the video at the
  // next check — a few milliseconds sit far under the seek threshold and would
  // otherwise never be heard.
  const seekNowRef = useRef(false);
  const mapRef = useRef(tempoMap);
  useEffect(() => {
    if (mapRef.current === tempoMap) return;
    mapRef.current = tempoMap;
    seekNowRef.current = true;
  }, [tempoMap]);

  useEffect(() => {
    if (!player) return;
    sendToYouTube(player, (alive) => alive.setPlaybackRate(1));
  }, [player]);

  // ── Pre-roll during the count-in ──────────────────────────────────────────
  const isCountingIn = isMetronomePlaying && !isAudioPlaying && countInRemaining > 0;
  const countInRef = useRef(countInRemaining);
  useEffect(() => {
    countInRef.current = countInRemaining;
  }, [countInRemaining]);
  useEffect(() => {
    if (!player || !isCountingIn) return undefined;
    const { tempoMap: map, effectiveBpm: bpm, getResumeBeat: resume } = paramsRef.current;
    const resumeBeat = resume?.() ?? 0;
    const ruler = tempoRulerRef.current;
    const mapBeat = map.isConstant && ruler ? ruler.toWarped(resumeBeat) : resumeBeat;
    const { seekToSec, playAfterSec } = youtubeCountInPlan(map, mapBeat, countInRef.current, bpm);
    let timer: number | undefined;
    if (playAfterSec <= 0) {
      sendToYouTube(player, (alive) => alive.seekTo(seekToSec, true));
      sendToYouTube(player, (alive) => alive.playVideo());
    } else {
      // Paused first: a video set going by its own play button (useVideoTransport)
      // would otherwise run on through the count-in.
      sendToYouTube(player, (alive) => alive.pauseVideo());
      sendToYouTube(player, (alive) => alive.seekTo(seekToSec, true));
      timer = window.setTimeout(() => sendToYouTube(player, (alive) => alive.playVideo()), playAfterSec * 1000);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [player, isCountingIn, tempoRulerRef]);

  // ── Following the tab ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!player) return undefined;
    if (!isMetronomePlaying) {
      sendToYouTube(player, (alive) => alive.pauseVideo());
      driftMsRef.current = 0;
      return undefined;
    }
    if (!isAudioPlaying || startTime === null) return undefined;

    let cancelled = false;
    let lastSeekAt = 0;
    let drifts: number[] = [];
    let introTimer: number | undefined;
    /** Seen playing in this run, and since the last seek of ours — only then is a pause the player's. */
    let hasPlayed = false;
    let isSettled = false;
    let pausedReadings = 0;
    // The pre-roll already started the video on the current map.
    seekNowRef.current = false;

    const check = async () => {
      const { tempoMap: map, effectiveBpm: bpm } = paramsRef.current;
      const warped = beatsSinceStart(Date.now(), startTime, bpm, null);
      const ruler = tempoRulerRef.current;
      const target = map.secForBeat(map.isConstant || !ruler ? warped : ruler.fromWarped(warped));
      const state = await readFromYouTube(player, (alive) => alive.getPlayerState());
      if (cancelled || state === null) return;
      if (target < 0) {
        if (state === YOUTUBE_STATE.playing) sendToYouTube(player, (alive) => alive.pauseVideo());
        // The tab opens with bars the video doesn't have: start the video on
        // its own 0:00 rather than at whichever check comes after it.
        if (introTimer === undefined && -target * 1000 <= CHECK_MS) {
          introTimer = window.setTimeout(
            () => sendToYouTube(player, (alive) => alive.playVideo()),
            -target * 1000,
          );
        }
        return;
      }
      if (state === YOUTUBE_STATE.buffering) return;
      // "Not started" halfway through a run is an ad: it plays out, or is skipped, untouched.
      if (state === YOUTUBE_STATE.unstarted && hasPlayed) return;
      if (state === YOUTUBE_STATE.paused && isSettled) {
        pausedReadings += 1;
        if (pausedReadings >= PAUSED_READINGS) {
          pausedReadings = 0;
          paramsRef.current.onPaused?.();
        }
        return;
      }
      pausedReadings = 0;
      if (state !== YOUTUBE_STATE.playing || seekNowRef.current) {
        // Ended early, never started — or nudged.
        seekNowRef.current = false;
        isSettled = false;
        sendToYouTube(player, (alive) => alive.seekTo(target, true));
        if (state !== YOUTUBE_STATE.playing) sendToYouTube(player, (alive) => alive.playVideo());
        lastSeekAt = Date.now();
        drifts = [];
        return;
      }
      hasPlayed = true;
      isSettled = true;
      const videoTime = await readFromYouTube(player, (alive) => alive.getCurrentTime());
      if (cancelled || videoTime === null) return;
      const drift = videoTime - target;
      driftMsRef.current = drift * 1000;
      drifts = [...drifts.slice(-4), drift];
      if (youtubeNeedsSeek(drifts, Date.now() - lastSeekAt)) {
        isSettled = false;
        sendToYouTube(player, (alive) => alive.seekTo(target, true));
        lastSeekAt = Date.now();
        drifts = [];
      }
    };

    void check();
    const id = window.setInterval(() => void check(), CHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.clearTimeout(introTimer);
    };
  }, [player, isMetronomePlaying, isAudioPlaying, startTime, tempoRulerRef]);

  return { driftMsRef };
}
