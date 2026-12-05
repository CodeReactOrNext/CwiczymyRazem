import type { AutoBackingResult } from "feature/autoBacking/generateAutoBacking";
import { generateAutoBacking } from "feature/autoBacking/generateAutoBacking";
import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";

import type { JamTrack } from "../types/jam.types";
import { barChords, formatBars } from "./jamChords";

/** The band's tempo for a track saved without one. */
export const JAM_DEFAULT_BPM = 90;

/**
 * The chords as 4/4 bars of rests, each chord's name over the beat it starts
 * on. The generated band reads the names and plays exactly those chords
 * (harmonize's "tab" source). Two chords in a bar get two beats each.
 */
export const buildJamTablature = (bars: readonly string[]): TablatureMeasure[] =>
  bars.map((bar) => {
    const chords = barChords(bar);
    const beats = 4 / Math.max(1, chords.length);
    return {
      timeSignature: [4, 4],
      beats: chords.map((chord) => ({ duration: beats, notes: [], chordName: chord })),
    };
  });

/**
 * What the band plays for a generated track: its chords, in its style and
 * tempo. Seeded by the track, so it sounds the same every time it is played.
 */
export const buildJamBacking = (
  track: Pick<JamTrack, "id" | "name" | "bars" | "bpm" | "style">,
): AutoBackingResult | null =>
  track.bars.length === 0
    ? null
    : generateAutoBacking({
        measures: buildJamTablature(track.bars),
        bpm: track.bpm ?? JAM_DEFAULT_BPM,
        title: track.name,
        description: formatBars(track.bars),
        seed: `jam-${track.id}`,
        style: track.style,
      });
