import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { getNoteFromFrequency, NOTES } from "utils/audio/noteUtils";

// The same cadence and thresholds as the mic note hunts (useNoteHunt).
const SAMPLE_MS = 50;
/** ~100 ms of one pitch before it counts: an attack reports wrong pitches for a moment. */
const CONFIRM_SAMPLES = 2;
const VOLUME_THRESHOLD = 0.01;

interface ScaleHuntMicOptions {
  active: boolean;
  frequencyRef: MutableRefObject<number>;
  volumeRef: MutableRefObject<number>;
  /** Called once per note played, with its MIDI number — octave and all, which
   *  is what tells the spots of one note name apart in a box. */
  onNote: (midi: number) => void;
}

/**
 * The mic side of Scale Note Hunt: reports each note the player plays, once,
 * when its pitch has held for a moment. The same note played again counts again
 * only after silence or another note. Returns the note being heard, for the
 * neck to ring.
 */
export function useScaleHuntMic({ active, frequencyRef, volumeRef, onNote }: ScaleHuntMicOptions): number | null {
  const [heard, setHeard] = useState<number | null>(null);
  const onNoteRef = useRef(onNote);
  useEffect(() => {
    onNoteRef.current = onNote;
  });

  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    let lastSample = 0;
    let stable: { midi: number; count: number; reported: boolean } | null = null;

    const tick = (now: number) => {
      if (now - lastSample >= SAMPLE_MS) {
        lastSample = now;
        const frequency = frequencyRef.current ?? 0;
        const volume = volumeRef.current ?? 0;
        const data = frequency > 40 && volume > VOLUME_THRESHOLD ? getNoteFromFrequency(frequency) : null;
        if (!data) {
          stable = null;
          setHeard(null);
        } else {
          const midi = (data.octave + 1) * 12 + NOTES.indexOf(data.note);
          if (stable?.midi === midi) stable.count++;
          else stable = { midi, count: 1, reported: false };
          if (stable.count >= CONFIRM_SAMPLES) {
            setHeard(midi);
            if (!stable.reported) {
              stable.reported = true;
              onNoteRef.current(midi);
            }
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, frequencyRef, volumeRef]);

  return active ? heard : null;
}
