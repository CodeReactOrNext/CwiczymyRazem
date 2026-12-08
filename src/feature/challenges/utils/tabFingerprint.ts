import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import { createTempoRulerFromMeasures } from "feature/exercisePlan/views/PracticeSession/hooks/tempoBeatClock";

/**
 * Recognising the one Guitar Pro file a challenge song is played to.
 *
 * Nobody hosts the file: the admin links its Ultimate Guitar page and every
 * player downloads it there. What travels instead is a fingerprint of the
 * notes of the played track. It is taken from the notes, not the bytes, so a
 * file re-saved in Guitar Pro still matches, while a tab with one note moved —
 * another version, or an edit that drops the hard bits — does not.
 */

/** Only what a player plays: bar lengths, rhythm, and which string and fret. */
const measureSignature = (measure: TablatureMeasure): string => {
  const [num, den] = measure.timeSignature;
  const beats = measure.beats
    .map((beat) => {
      const notes = [...beat.notes]
        .sort((a, b) => a.string - b.string || a.fret - b.fret)
        .map((note) => `${note.string}:${note.isDead ? "x" : note.fret}`)
        .join(",");
      return `${Math.round(beat.duration * 1000)}${beat.tuplet ? `t${beat.tuplet}` : ""}[${notes}]`;
    })
    .join(";");
  return `${num}/${den}|${beats}`;
};

/** FNV-1a over UTF-16 code units, from a given seed. */
const fnv1a = (text: string, seed: number): number => {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
};

const hex = (value: number) => value.toString(16).padStart(8, "0");

/** 16 hex characters identifying a track's notes. */
export const tabFingerprint = (measures: readonly TablatureMeasure[]): string => {
  const text = measures.map(measureSignature).join("\n");
  return hex(fnv1a(text, 0x811c9dc5)) + hex(fnv1a(text, 0x01234567));
};

/** The short form shown to the admin: "9c41·07ad". */
export const shortFingerprint = (fingerprint: string): string =>
  `${fingerprint.slice(0, 4)}·${fingerprint.slice(4, 8)}`;

interface FingerprintTrack {
  measures: TablatureMeasure[];
}

/**
 * The track of a dropped file that matches the challenge's, or -1. The expected
 * index is tried first; any other track with the same notes is accepted too, so
 * a file whose tracks were reordered still plays.
 */
export const findMatchingTrack = (
  tracks: readonly FingerprintTrack[],
  fingerprint: string,
  expectedIndex: number,
): number => {
  const expected = tracks[expectedIndex];
  if (expected && tabFingerprint(expected.measures) === fingerprint) return expectedIndex;
  return tracks.findIndex((track, index) => index !== expectedIndex && tabFingerprint(track.measures) === fingerprint);
};

/** One pass of the tab in seconds at `bpm`, tempo changes included — as the session counts it. */
export const tabDurationSec = (measures: TablatureMeasure[], bpm: number): number => {
  if (!(bpm > 0) || measures.length === 0) return 0;
  const ruler = createTempoRulerFromMeasures(measures);
  return (ruler.totalWarped * 60) / bpm;
};
