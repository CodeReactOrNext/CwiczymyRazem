import { errorMessage } from "feature/admin/hooks/useAdminChallenges";
import type { RecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { useWritePlayAlongAsAdmin } from "feature/challenges/services/playAlong.service";
import {
  EARLIEST_START_MS,
  nudgePlayAlongStart,
} from "feature/challenges/utils/playAlongSync";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

/** What the video dock shows the admin to fix the sync by ear. */
export interface ChallengeSyncControls {
  /** How far the start has moved in this run, in ms. */
  movedMs: number;
  /** Some of that move isn't saved yet. */
  hasUnsaved: boolean;
  onNudge: (deltaMs: number) => void;
  onSave: () => void;
  isSaving: boolean;
}

/** One click of the dock's arrows, or one press of [ or ]; Shift moves five times as far. */
export const SYNC_NUDGE_STEP_MS = 10;
const COARSE_FACTOR = 5;

/**
 * The video's start as a run plays it: the song's saved sync, moved by however
 * much the admin nudged it during this run. Only the video follows the nudge —
 * the tab keeps the tempo curve it started with, which a shift doesn't change.
 * Save sends only what moved since the last save, as the stored start may have
 * taken the earlier part already.
 */
export const useChallengeSyncNudge = (
  run: ExercisePlan["challenge"] | null,
): { tempoMap: RecordingTempoMap; controls: ChallengeSyncControls | null } => {
  const [nudgeMs, setNudgeMs] = useState(0);
  const [savedMs, setSavedMs] = useState(0);
  const write = useWritePlayAlongAsAdmin(run?.challengeId ?? "");

  const offsetMs = run?.offsetMs ?? 0;
  const tempoAnchors = run?.tempoAnchors;
  const bpm = run?.bpm ?? 120;
  const tempoMap = useMemo(() => {
    const moved = nudgePlayAlongStart({ offsetMs, tempoAnchors }, nudgeMs);
    return createRecordingTempoMap({
      anchors: moved.tempoAnchors ?? [],
      offsetMs: moved.offsetMs,
      sourceBpm: bpm,
    });
  }, [offsetMs, tempoAnchors, bpm, nudgeMs]);

  const onNudge = useCallback(
    (deltaMs: number) =>
      setNudgeMs((current) =>
        Math.max(EARLIEST_START_MS - offsetMs, current + deltaMs),
      ),
    [offsetMs],
  );

  // [ and ] as in a synced recording's session (useBackingNudgeKeys) — a run
  // has no recording of its own, so the keys are free. By code, not key: with
  // Shift held most layouts report { and }.
  const canAdjust = !!run?.canAdjustSync;
  useEffect(() => {
    if (!canAdjust) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      if (event.code !== "BracketLeft" && event.code !== "BracketRight") return;
      event.preventDefault();
      const direction = event.code === "BracketLeft" ? -1 : 1;
      onNudge(
        direction * SYNC_NUDGE_STEP_MS * (event.shiftKey ? COARSE_FACTOR : 1),
      );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canAdjust, onNudge]);

  const songId = run?.songId;
  const { mutate } = write;
  const onSave = useCallback(() => {
    const deltaMs = nudgeMs - savedMs;
    if (!songId || deltaMs === 0) return;
    mutate(
      { songId, change: { action: "nudge", deltaMs } },
      {
        onSuccess: () => {
          setSavedMs(nudgeMs);
          toast.success("Sync saved");
        },
        onError: (error) =>
          toast.error(errorMessage(error, "Couldn't save the sync")),
      },
    );
  }, [songId, nudgeMs, savedMs, mutate]);

  const controls = canAdjust
    ? {
        movedMs: nudgeMs,
        hasUnsaved: nudgeMs !== savedMs,
        onNudge,
        onSave,
        isSaving: write.isPending,
      }
    : null;
  return { tempoMap, controls };
};
