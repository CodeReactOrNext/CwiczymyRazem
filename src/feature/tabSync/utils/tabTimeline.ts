import type { TablatureMeasure } from "feature/exercisePlan/types/exercise.types";
import type { ParsedGp } from "feature/songs/services/gp5Parser.service";

/**
 * A tab laid out the way the sync tool draws it: bars and notes counted in
 * quarter notes from the tab's beat 0 — the same beats a recording's tempo
 * anchors are pinned to.
 *
 * A bar is as long as its beats add up to, which is how the practice session
 * counts them too (createTempoRulerFromMeasures). Counting from the time
 * signature instead would put every bar after an incomplete one somewhere the
 * session never plays it.
 */

export interface TimelineBar {
  startBeat: number;
  beats: number;
  /** Tempo of this bar relative to the file's own tempo (1 when unchanged). */
  ratio: number;
  /** Name of a part of the song that starts here ("Chorus"). */
  section?: string;
}

export interface TimelineNote {
  beat: number;
  /** How long it is written, in quarter notes. */
  dur: number;
  /** 1 is the highest string, as in the tab. */
  string: number;
  fret: number;
  dead?: boolean;
  palmMute?: boolean;
  /** Sounding pitch, when the file says it. */
  midi?: number;
}

export interface TimelinePart {
  /** Index of the track in the parsed file. */
  trackIndex: number;
  name: string;
  kind: "guitar" | "bass";
  strings: number;
  /** One per string, highest string first. */
  labels: string[];
  notes: TimelineNote[];
}

export interface TabTimeline {
  bars: TimelineBar[];
  totalBeats: number;
  /** The file's own tempo — what a recording is measured against. */
  tempo: number;
  /** Guitar and bass tracks, the ones that read as tab. */
  parts: TimelinePart[];
  /**
   * Per bar, the beats where something in the tab starts — every pitched track
   * and the drums. These are the moments a recording should have a hit at,
   * and what the tool checks a bar's sync against.
   */
  checkpoints: number[][];
}

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

const DEFAULT_OPEN: Record<string, number[]> = {
  guitar6: [64, 59, 55, 50, 45, 40],
  guitar7: [64, 59, 55, 50, 45, 40, 35],
  guitar8: [64, 59, 55, 50, 45, 40, 35, 30],
  bass4: [43, 38, 33, 28],
  bass5: [43, 38, 33, 28, 23],
  bass6: [48, 43, 38, 33, 28, 23],
};

/** String names, highest first; the top string is lower-case when it shares
 *  the bottom one's name, the way tab writes "e" over "E". */
export function stringLabels(openMidi: number[]): string[] {
  const names = openMidi.map(
    (midi) => NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12],
  );
  if (names.length > 1 && names[0] === names[names.length - 1])
    names[0] = names[0].toLowerCase();
  return names;
}

const barBeats = (measure: TablatureMeasure): number => {
  const sum = measure.beats.reduce((total, beat) => total + beat.duration, 0);
  if (sum > 0) return sum;
  const [top, bottom] = measure.timeSignature;
  return (top * 4) / (bottom || 4);
};

type ParsedTrack = ParsedGp["tracks"][number];

const isTabTrack = (track: ParsedTrack) =>
  track.trackType === "guitar" || track.trackType === "bass";

export function buildTabTimeline(parsed: ParsedGp): TabTimeline {
  const tracks = parsed.tracks;
  const reference =
    tracks.find((track) => isTabTrack(track) && track.measures.length) ??
    tracks[0];
  const measures = reference?.measures ?? [];

  const bars: TimelineBar[] = [];
  let beat = 0;
  let ratio = 1;
  for (const measure of measures) {
    if (measure.tempoChange !== undefined && measure.tempoChange > 0)
      ratio = measure.tempoChange;
    const beats = barBeats(measure);
    bars.push({
      startBeat: beat,
      beats,
      ratio,
      ...(measure.section ? { section: measure.section } : {}),
    });
    beat += beats;
  }
  const totalBeats = beat;

  const notesOf = (track: ParsedTrack): TimelineNote[] => {
    const notes: TimelineNote[] = [];
    track.measures.forEach((measure, index) => {
      let at = bars[index]?.startBeat;
      if (at === undefined) return;
      for (const tabBeat of measure.beats) {
        for (const note of tabBeat.notes) {
          notes.push({
            beat: at,
            dur: tabBeat.duration,
            string: note.string,
            fret: note.fret,
            ...(note.isDead ? { dead: true } : {}),
            ...(note.isPalmMute ? { palmMute: true } : {}),
            ...(note.midiNote !== undefined ? { midi: note.midiNote } : {}),
          });
        }
        at += tabBeat.duration;
      }
    });
    return notes.sort((a, b) => a.beat - b.beat || a.string - b.string);
  };

  const parts: TimelinePart[] = [];
  tracks.forEach((track, trackIndex) => {
    if (!isTabTrack(track)) return;
    const kind = track.trackType as "guitar" | "bass";
    const strings = Math.max(1, track.stringCount || (kind === "bass" ? 4 : 6));
    const open =
      track.openStringMidi?.length === strings
        ? track.openStringMidi
        : (DEFAULT_OPEN[`${kind}${strings}`] ??
          DEFAULT_OPEN[kind === "bass" ? "bass4" : "guitar6"].slice(
            0,
            strings,
          ));
    parts.push({
      trackIndex,
      name: track.name,
      kind,
      strings,
      labels: stringLabels(open),
      notes: notesOf(track),
    });
  });

  // Vocals are left out: a sung line rarely starts exactly on a hit.
  const checkpointSets = bars.map(() => new Set<number>());
  tracks.forEach((track) => {
    if (track.trackType === "vocals") return;
    track.measures.forEach((measure, index) => {
      const bar = bars[index];
      if (!bar) return;
      let at = bar.startBeat;
      for (const tabBeat of measure.beats) {
        if (tabBeat.notes.length)
          checkpointSets[index].add(Math.round(at * 1000) / 1000);
        at += tabBeat.duration;
      }
    });
  });
  const checkpoints = checkpointSets.map((set) =>
    [...set].sort((a, b) => a - b),
  );

  return {
    bars,
    totalBeats,
    tempo: parsed.tempo > 0 ? parsed.tempo : 120,
    parts,
    checkpoints,
  };
}

/** Index of the bar a beat falls in; the last bar past the end, 0 before it. */
export function barAtBeat(bars: readonly TimelineBar[], beat: number): number {
  if (!bars.length || beat <= 0) return 0;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].startBeat <= beat) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** First note at or after a beat. */
export function firstNoteFrom(
  notes: readonly TimelineNote[],
  beat: number,
): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].beat < beat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
