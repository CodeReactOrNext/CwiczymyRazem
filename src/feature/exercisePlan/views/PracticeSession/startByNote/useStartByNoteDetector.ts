import { useSessionTunerStore } from "feature/tuner/store/sessionTunerStore";
import type { RefObject } from "react";
import { useEffect } from "react";

import {
  type StartNotePhase,
  topStartNoteKey,
  useStartByNoteLive,
  useStartByNoteSettings,
} from "./startByNoteStore";
import {
  advanceStartNoteHold,
  centsFromOpenString,
  initialStartNoteHold,
  isStartNoteHeld,
  startNoteProgress,
} from "./startNoteHold";

/** Same gate as the tuner's: below it the reading is the last note's, not a note. */
const MIN_FREQUENCY_HZ = 30;
const MIN_VOLUME = 0.005;
/** The full key stays up this long after the press, if the key does. */
const DONE_MS = 700;
/** Smallest change in the fill worth telling the keys about. */
const PROGRESS_STEP = 0.02;

interface StartByNoteDetectorOptions {
  frequencyRef: RefObject<number>;
  volumeRef: RefObject<number>;
  /** The open A string's pitch in the session's tuning. */
  targetHz: number;
  /** The input is open and the session waits on a key (not playing, not in setup). */
  active: boolean;
}

/**
 * Listens for the open A string while a key it can press is up, and presses
 * the one on top once the string has rung long enough (see startNoteHold).
 */
export function useStartByNoteDetector({
  frequencyRef,
  volumeRef,
  targetHz,
  active,
}: StartByNoteDetectorOptions) {
  const isEnabled = useStartByNoteSettings((s) => s.enabled);
  const hasKey = useStartByNoteLive((s) => s.keys.length > 0);
  const isTunerOpen = useSessionTunerStore((s) => s.isDialogOpen);
  const isRunning = active && isEnabled && hasKey && !isTunerOpen && targetHz > 0;

  useEffect(() => {
    if (!isRunning) return undefined;
    const live = useStartByNoteLive.getState();
    live.setLive({ listening: true, phase: "idle", progress: 0 });

    // Starts unarmed every time a key comes up — see START_NOTE_ARM_MS.
    let hold = initialStartNoteHold();
    let last = performance.now();
    let doneUntil = 0;
    let raf = 0;

    const publish = (phase: StartNotePhase, progress: number) => {
      const current = useStartByNoteLive.getState();
      if (
        current.phase !== phase
        || Math.abs(current.progress - progress) >= PROGRESS_STEP
        || (progress === 0 && current.progress !== 0)
      ) {
        current.setLive({ phase, progress });
      }
    };

    const tick = (now: number) => {
      // A background tab stalls the frames; one long frame is not a long note.
      const dtMs = Math.min(100, now - last);
      last = now;

      if (doneUntil) {
        if (now < doneUntil) {
          raf = requestAnimationFrame(tick);
          return;
        }
        doneUntil = 0;
        publish("idle", 0);
      }

      const frequency = frequencyRef.current ?? 0;
      const volume = volumeRef.current ?? 0;
      const cents = frequency > MIN_FREQUENCY_HZ && volume > MIN_VOLUME
        ? centsFromOpenString(frequency, targetHz)
        : null;
      hold = advanceStartNoteHold(hold, cents, dtMs);

      if (isStartNoteHeld(hold)) {
        hold = initialStartNoteHold();
        doneUntil = now + DONE_MS;
        publish("done", 1);
        topStartNoteKey(useStartByNoteLive.getState().keys)?.press();
      } else {
        const progress = startNoteProgress(hold);
        publish(progress > 0 ? "hearing" : "idle", progress);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      useStartByNoteLive.getState().setLive({ listening: false, phase: "idle", progress: 0 });
    };
  }, [isRunning, frequencyRef, volumeRef, targetHz]);
}
