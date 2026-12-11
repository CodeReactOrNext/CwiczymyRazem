import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import {
  useNoteMarks,
  useNoteMatchingContext,
} from "feature/exercisePlan/views/PracticeSession/contexts/NoteMatchingContext";
import { useEffect, useMemo, useRef } from "react";

import { clearFretboardFeed, pushFretboardSnapshot, setFretboardRange } from "../services/fretboardFeed";
import { useTakeStore } from "../store/takeStore";
import { flattenTab, marksAt, neckRange } from "../utils/fretboardMarks";

interface TakeFretboardFeedProps {
  tablature: readonly TablatureMeasure[];
  isPlaying: boolean;
}

/**
 * Tells a camera take what the fretboard shows (fretboardFeed.ts): on every
 * animation frame while one runs, the tab's notes around the cursor, lit the
 * way the run judged them. Renders nothing; does nothing while no camera take
 * is on.
 */
export function TakeFretboardFeed({ tablature, isPlaying }: TakeFretboardFeedProps) {
  const filming = useTakeStore(
    (state) => state.activeCamera && (state.status === "starting" || state.status === "recording"),
  );
  const { currentBeatsElapsedRef } = useNoteMatchingContext();
  const { hitNotes, missedNotes } = useNoteMarks();
  // Read by the frame loop, which must not restart with every note judged.
  const marksRef = useRef({ hitNotes, missedNotes });
  useEffect(() => {
    marksRef.current = { hitNotes, missedNotes };
  }, [hitNotes, missedNotes]);

  const tab = useMemo(() => flattenTab(tablature), [tablature]);

  useEffect(() => {
    if (!filming) return undefined;
    setFretboardRange(neckRange(tab.notes));
    let frame = 0;
    const tick = () => {
      const { hitNotes: hit, missedNotes: missed } = marksRef.current;
      pushFretboardSnapshot({
        atMs: Date.now(),
        // Stopped, the cursor rests on the first beat: nothing is being played.
        marks: isPlaying ? marksAt(currentBeatsElapsedRef.current, tab, hit, missed) : [],
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [filming, isPlaying, tab, currentBeatsElapsedRef]);

  // A take that ended leaves no neck behind for the next one.
  useEffect(() => {
    if (filming) return undefined;
    return () => {
      clearFretboardFeed();
      setFretboardRange(null);
    };
  }, [filming]);

  return null;
}
