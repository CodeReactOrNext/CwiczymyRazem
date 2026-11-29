import type { MutableRefObject } from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  createTrackObjectUrl,
  getBackingTrackApi,
  isDesktopBackingAvailable,
} from "../services/backingTrackBridge";
import type {
  BackingAlignment,
  BackingStem,
  BackingTrackAssignment,
} from "../types/backingTrack.types";
import { DEFAULT_ALIGNMENT } from "../types/backingTrack.types";
import type { ScoreClock } from "../utils/backingSync";
import type { RecordingTempoMap } from "../utils/tempoMap";
import { createRecordingTempoMap } from "../utils/tempoMap";
import type { PlayableStem } from "./useFileStemsPlayer";
import { useFileStemsPlayer } from "./useFileStemsPlayer";

/** Volume drags fire continuously — settle before touching disk. */
const PERSIST_DEBOUNCE_MS = 400;

// The preload bridge never changes for the life of the page. useSyncExternalStore
// is here for its server snapshot: reading window during the first client
// render would disagree with the server's HTML.
const subscribeNever = () => () => {};
const noDesktopOnServer = () => false;

const EMPTY_URLS: Record<string, string> = {};

interface UseBackingTrackSessionOptions {
  /**
   * Where to look for the recording, first hit wins: the tab's own key
   * (tabBackingKey) — a recording and its sync belong to the tab, set up in My
   * Tabs — then the song's id, where recordings used to be kept. Empty keeps
   * the hook idle.
   */
  keys: readonly string[];
  /** The tab's own tempo, the recording's nominal tempo when nothing is stored. */
  gpTempo: number | null;
  isPlaying: boolean;
  startTime: number | null;
  /**
   * The session's tempo curve, when the tab has one. Wall time from
   * `startTime` counts warped beats, and the recording needs the score beat.
   * A ref, so a rebuilt curve doesn't restart the player's sync loop.
   */
  scoreClockRef: MutableRefObject<ScoreClock | null>;
  getResumeBeat?: () => number;
  effectiveBpm: number;
  /** Told once per set of keys when a recording turns up, with what was stored. */
  onRecordingFound?: (assignment: BackingTrackAssignment) => void;
}

export interface BackingTrackController {
  /** A recording is set up for this tab on this computer. */
  enabled: boolean;
  stems: BackingStem[];
  /** How the recording lines up with the tab — written by the sync tool in My Tabs. */
  alignment: BackingAlignment;
  /** For the session's own small changes: the [ ] nudge and the volume. */
  setAlignment: (patch: Partial<BackingAlignment>) => void;
  /** Where the tab's bars fall inside the recording, pins and all. */
  tempoMap: RecordingTempoMap;
  driftMsRef: MutableRefObject<number>;
  playbackRate: number;
  durationSec: number | null;
  isTrackLoading: boolean;
  error: string | null;
}

/**
 * Plays a tab's recording under the session, lined up the way the sync tool
 * left it. Mounted once per session (in PracticeSession, never in a view —
 * the desktop and mobile views mount at the same time, and two copies would
 * play the recording twice).
 */
export function useBackingTrackSession({
  keys,
  gpTempo,
  isPlaying,
  scoreClockRef,
  startTime,
  effectiveBpm,
  onRecordingFound,
}: UseBackingTrackSessionOptions): BackingTrackController {
  const desktopAvailable = useSyncExternalStore(
    subscribeNever,
    isDesktopBackingAvailable,
    noDesktopOnServer,
  );
  const keysId = keys.join("|");

  // What was read, and under which keys — a routine stepping from one song to
  // the next must never show the first one's recording against the second.
  const [loaded, setLoaded] = useState<{
    keysId: string;
    key: string | null;
    assignment: BackingTrackAssignment | null;
  } | null>(null);
  const current = loaded?.keysId === keysId ? loaded : null;
  const assignment = current?.assignment ?? null;
  const [error, setError] = useState<string | null>(null);
  const foundRef = useRef(onRecordingFound);
  useEffect(() => {
    foundRef.current = onRecordingFound;
  });

  useEffect(() => {
    const api = getBackingTrackApi();
    if (!api || !keysId) return;
    let cancelled = false;
    const list = keysId.split("|");
    (async () => {
      for (const key of list) {
        const stored = await api.getAssignment(key).catch(() => null);
        if (stored?.stems?.length) return { key, assignment: stored };
      }
      return { key: list[0] ?? null, assignment: null };
    })().then((found) => {
      if (cancelled) return;
      setLoaded({ keysId, ...found });
      if (found.assignment) foundRef.current?.(found.assignment);
    });
    return () => {
      cancelled = true;
    };
  }, [keysId, desktopAvailable]);

  const defaultSourceBpm =
    gpTempo && gpTempo > 0 ? gpTempo : DEFAULT_ALIGNMENT.sourceBpm;
  const alignment = useMemo<BackingAlignment>(
    () => ({
      offsetMs: assignment?.offsetMs ?? DEFAULT_ALIGNMENT.offsetMs,
      sourceBpm: assignment?.sourceBpm ?? defaultSourceBpm,
      tempoAnchors: assignment?.tempoAnchors ?? [],
      volume: assignment?.volume ?? DEFAULT_ALIGNMENT.volume,
      muted: assignment?.muted ?? DEFAULT_ALIGNMENT.muted,
    }),
    [assignment, defaultSourceBpm],
  );

  const tempoMap = useMemo(
    () =>
      createRecordingTempoMap({
        anchors: alignment.tempoAnchors,
        offsetMs: alignment.offsetMs,
        sourceBpm: alignment.sourceBpm,
      }),
    [alignment.tempoAnchors, alignment.offsetMs, alignment.sourceBpm],
  );

  // ── Persistence of the session's own changes ────────────────────────────────
  const pendingRef = useRef<{
    key: string | null;
    patch: Partial<BackingTrackAssignment>;
  }>({ key: null, patch: {} });
  const timerRef = useRef<number | null>(null);
  const flush = useCallback(() => {
    const { key, patch } = pendingRef.current;
    pendingRef.current = { key: null, patch: {} };
    const api = getBackingTrackApi();
    if (!api || !key || !Object.keys(patch).length) return;
    api.saveAssignment(key, patch).catch(() => {
      /* best effort — the session already plays the change */
    });
  }, []);
  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        flush();
      }
    },
    [flush],
  );

  const [realignKey, setRealignKey] = useState(0);
  const setAlignment = useCallback(
    (patch: Partial<BackingAlignment>) => {
      if (!current?.key || !current.assignment) return;
      const key = current.key;
      setLoaded((prev) =>
        prev && prev.keysId === current.keysId && prev.assignment
          ? { ...prev, assignment: { ...prev.assignment, ...patch } }
          : prev,
      );
      if (pendingRef.current.key !== key)
        pendingRef.current = { key, patch: {} };
      pendingRef.current.patch = { ...pendingRef.current.patch, ...patch };
      if ("offsetMs" in patch || "tempoAnchors" in patch)
        setRealignKey((value) => value + 1);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        flush();
      }, PERSIST_DEBOUNCE_MS);
    },
    [current, flush],
  );

  // ── The files ───────────────────────────────────────────────────────────────
  const stems = useMemo(
    () => (desktopAvailable ? (assignment?.stems ?? []) : []),
    [assignment, desktopAvailable],
  );

  // Bytes → Blob URL, one per stem, revoked as they go.
  const [loadedUrls, setLoadedUrls] = useState<{
    key: string;
    urls: Record<string, string>;
  } | null>(null);
  const activeStemKey = stems.map((stem) => stem.trackId).join("|");
  useEffect(() => {
    if (!activeStemKey) return;
    const trackIds = activeStemKey.split("|");
    let cancelled = false;
    const created: string[] = [];
    Promise.all(
      trackIds.map((trackId) =>
        createTrackObjectUrl(trackId)
          .then((url) => [trackId, url] as const)
          .catch(() => [trackId, null] as const),
      ),
    ).then((entries) => {
      if (cancelled) {
        for (const [, url] of entries) if (url) URL.revokeObjectURL(url);
        return;
      }
      const urls: Record<string, string> = {};
      let missing = 0;
      for (const [trackId, url] of entries) {
        if (!url) {
          missing += 1;
          continue;
        }
        created.push(url);
        urls[trackId] = url;
      }
      setLoadedUrls({ key: activeStemKey, urls });
      setError(
        missing > 0 ? "Some recordings are missing from the library." : null,
      );
    });
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [activeStemKey]);

  const stemUrls =
    loadedUrls?.key === activeStemKey ? loadedUrls.urls : EMPTY_URLS;
  const playableStems = useMemo<PlayableStem[]>(
    () =>
      stems.map((stem) => ({
        trackId: stem.trackId,
        src: stemUrls[stem.trackId] ?? null,
        volume: stem.volume,
        muted: stem.muted,
        offsetMs: stem.offsetMs,
      })),
    [stems, stemUrls],
  );
  const isTrackLoading =
    stems.length > 0 && playableStems.some((stem) => !stem.src) && !error;

  const enabled = desktopAvailable && stems.length > 0;
  const filePlayer = useFileStemsPlayer({
    stems: playableStems,
    isPlaying: enabled && isPlaying,
    startTime,
    scoreClockRef,
    effectiveBpm,
    offsetMs: alignment.offsetMs,
    tempoMap,
    masterVolume: alignment.volume,
    masterMuted: alignment.muted,
    realignKey,
  });

  return {
    enabled,
    stems,
    alignment,
    setAlignment,
    tempoMap,
    driftMsRef: filePlayer.driftMsRef,
    playbackRate: effectiveBpm / (alignment.sourceBpm || 1),
    durationSec: filePlayer.durationSec,
    isTrackLoading,
    error: error ?? filePlayer.error,
  };
}
