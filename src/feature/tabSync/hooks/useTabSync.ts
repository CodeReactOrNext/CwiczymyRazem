import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import type {
  BackingTrackAssignment,
  BackingTrackMeta,
} from "feature/backingTrack/types/backingTrack.types";
import {
  analyzeRecording,
  type RecordingData,
} from "feature/tabSync/services/recordingAnalysis";
import {
  loadTabForSync,
  removeTabRecording,
  restoreTabRecording,
  saveTabSync,
  setTabRecording,
  type TabForSync,
} from "feature/tabSync/services/tabSyncStore";
import { initialGuess } from "feature/tabSync/utils/syncFit";
import {
  alignmentFromState,
  type SyncState,
} from "feature/tabSync/utils/syncState";
import { useTranslation } from "hooks/useTranslation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const SAVE_DELAY_MS = 500;

interface LoadedRecording {
  recording: RecordingData;
  name: string;
  /** Where the tool first put the tab — "Start over" returns here. */
  guess: SyncState;
}

/** A tab of the player's with its recording on this computer, and the sync between them saved as it changes. */
export function useTabSync(
  userId: string | null | undefined,
  fileId: string | null,
  enabled: boolean,
) {
  const { t } = useTranslation("backing_track");
  const queryClient = useQueryClient();
  const tab = useQuery({
    queryKey: ["tab-sync", userId, fileId],
    queryFn: () => loadTabForSync(userId as string, fileId as string),
    enabled: enabled && !!userId && !!fileId,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const data = tab.data;
  const assignment = data?.assignment ?? null;
  const trackId = assignment?.stems?.[0]?.trackId ?? null;

  const [picking, setPicking] = useState(false);

  const setAssignment = useCallback(
    (next: BackingTrackAssignment | null) =>
      queryClient.setQueryData<TabForSync>(
        ["tab-sync", userId, fileId],
        (prev) => (prev ? { ...prev, assignment: next } : prev),
      ),
    [queryClient, userId, fileId],
  );

  // The recording, decoded and listened through once per pick. A recording
  // with no sync yet gets the tool's first guess saved straight away, so the
  // tab plays lined up even if the player only glances at it.
  const recording = useQuery({
    queryKey: ["tab-sync-recording", fileId, trackId],
    enabled: !!data && !!trackId,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    queryFn: async (): Promise<LoadedRecording> => {
      const api = getBackingTrackApi();
      const track = api ? await api.readTrack(trackId as string) : null;
      if (!track || !data) throw new Error("missing");
      const analysed = await analyzeRecording(new Uint8Array(track.data));
      const guess = initialGuess(data.timeline, analysed.onsets);
      const stored = data.assignment;
      if (stored && stored.offsetMs === 0 && !stored.tempoAnchors?.length) {
        const saved = await saveTabSync(
          data.key,
          alignmentFromState(guess, data.timeline),
        ).catch(() => null);
        if (saved) setAssignment(saved);
      }
      return { recording: analysed, name: track.name, guess };
    },
  });

  // ── Saving, settled ────────────────────────────────────────────────────────
  const pendingRef = useRef<SyncState | null>(null);
  const timerRef = useRef<number | null>(null);
  /** Saves what is waiting; resolves to the sync as it is stored then. */
  const flush =
    useCallback(async (): Promise<BackingTrackAssignment | null> => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      const state = pendingRef.current;
      pendingRef.current = null;
      if (state && data) {
        try {
          const saved = await saveTabSync(
            data.key,
            alignmentFromState(state, data.timeline),
          );
          if (saved) setAssignment(saved);
        } catch {
          toast.error(t("sync.save_failed"));
        }
      }
      return (
        queryClient.getQueryData<TabForSync>(["tab-sync", userId, fileId])
          ?.assignment ?? null
      );
    }, [data, setAssignment, queryClient, userId, fileId, t]);
  const schedule = useCallback(
    (state: SyncState) => {
      pendingRef.current = state;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );
  useEffect(() => () => void flush(), [flush]);

  const pick = async (track: BackingTrackMeta) => {
    if (!data) return;
    setPicking(false);
    if (track.id === trackId) return;
    // A new recording starts unsynced: the analysis places the tab in it.
    const stored = await setTabRecording(data.key, track.id, {
      offsetMs: 0,
      sourceBpm: data.timeline.tempo,
      tempoAnchors: [],
    }).catch(() => null);
    if (stored) setAssignment(stored);
    else toast.error(t("sync.save_failed"));
  };

  const removeRecording = async () => {
    if (!data || !assignment) return;
    const previous = assignment;
    await removeTabRecording(data.key).catch(() => {});
    setAssignment(null);
    toast(t("sync.removed"), {
      action: {
        label: t("sync.undo"),
        onClick: () =>
          void restoreTabRecording(data.key, previous).then(
            (saved) => saved && setAssignment(saved),
          ),
      },
    });
  };

  return {
    data,
    isTabError: tab.isError,
    title: data ? data.file.name.replace(/\.(gp\w*|rqpack)$/i, "") : "",
    assignment,
    trackId,
    recording: recording.data,
    isRecordingError: recording.isError,
    picking,
    setPicking,
    pick,
    removeRecording,
    schedule,
    flush,
  };
}
