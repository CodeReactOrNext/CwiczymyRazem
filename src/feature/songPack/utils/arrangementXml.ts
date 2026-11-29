import type { SongPackBeat, SongPackBend, SongPackNote, SongPackPart, SongPackSection, SongPackTab } from "../types/songPack.types";

/**
 * Reads an arrangement XML, the plain-text chart a song editor such as EOF
 * exports: one file per part (lead, rhythm, bass), every note timed in seconds
 * against the song's recording.
 *
 * A chart can hold the song at several difficulty levels, each phrase topping
 * out at its own one, so the full arrangement is every phrase taken from the
 * highest level it reaches.
 */

export const ARRANGEMENT_XML_EXTENSION = ".xml";

export const isArrangementXml = (fileName: string | null | undefined): boolean =>
  !!fileName?.toLowerCase().endsWith(ARRANGEMENT_XML_EXTENSION);

export interface ArrangementXmlPart extends SongPackPart {
  title: string;
  artist: string;
  lengthSec: number;
}

const STRINGS = 6;
const BASS_STRINGS = 4;

// Lead first: it is the part most people open a song for.
const PART_ORDER = ["lead", "rhythm", "combo", "bass"];

const childrenNamed = (parent: Element | null | undefined, name: string): Element[] =>
  parent ? Array.from(parent.children).filter((child) => child.tagName === name) : [];

const child = (parent: Element | null | undefined, name: string): Element | null =>
  childrenNamed(parent, name)[0] ?? null;

/** `<list><item/>…</list>` → the items, or none when the list is missing. */
const listOf = (parent: Element | null | undefined, listName: string, itemName: string): Element[] =>
  childrenNamed(child(parent, listName), itemName);

const textOf = (parent: Element, name: string): string => child(parent, name)?.textContent?.trim() ?? "";

const num = (element: Element, name: string, fallback = 0): number => {
  const raw = element.getAttribute(name);
  if (raw === null || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
};

const flag = (element: Element, name: string): boolean => num(element, name) > 0;

/** Attributes a chord as a whole carries for every string it sounds. */
interface ChordFlags {
  palmMute: boolean;
  mute: boolean;
  accent: boolean;
}

function readBends(element: Element, time: number): SongPackBend[] | undefined {
  const bends = listOf(element, "bendValues", "bendValue")
    .map((bend) => ({ time: num(bend, "time", time), step: num(bend, "step") }))
    .filter((bend) => bend.step > 0);
  if (bends.length > 0) return bends;
  // Older exports keep only the height of the bend on the note itself.
  const step = num(element, "bend");
  return step > 0 ? [{ time, step }] : undefined;
}

function readNote(element: Element, chordName?: string, chordFlags?: ChordFlags): SongPackNote | null {
  const time = num(element, "time", Number.NaN);
  const string = num(element, "string", -1);
  const fret = num(element, "fret", -1);
  if (!Number.isFinite(time) || string < 0 || fret < 0) return null;

  const note: SongPackNote = { time, string, fret, sustain: Math.max(0, num(element, "sustain")) };
  if (chordName) note.chord = chordName;
  if (flag(element, "hammerOn")) note.hammerOn = true;
  if (flag(element, "pullOff")) note.pullOff = true;
  if (flag(element, "palmMute") || chordFlags?.palmMute) note.palmMute = true;
  if (flag(element, "mute") || chordFlags?.mute) note.mute = true;
  if (flag(element, "harmonic")) note.harmonic = true;
  if (flag(element, "harmonicPinch")) note.pinchHarmonic = true;
  if (flag(element, "accent") || chordFlags?.accent) note.accent = true;
  if (flag(element, "tap")) note.tap = true;
  if (flag(element, "vibrato")) note.vibrato = true;
  const slideTo = num(element, "slideTo", -1);
  if (slideTo >= 0) note.slideTo = slideTo;
  const slideUnpitchTo = num(element, "slideUnpitchTo", -1);
  if (slideUnpitchTo >= 0) note.slideUnpitchTo = slideUnpitchTo;
  const bends = readBends(element, time);
  if (bends) note.bends = bends;
  return note;
}

interface ChordShape {
  name: string;
  /** Fret per string, lowest string first; -1 where the string is not played. */
  frets: number[];
}

function readChordShapes(song: Element): ChordShape[] {
  return listOf(song, "chordTemplates", "chordTemplate").map((template) => ({
    name: (template.getAttribute("chordName") || template.getAttribute("displayName") || "").trim(),
    frets: Array.from({ length: STRINGS }, (_, string) => num(template, `fret${string}`, -1)),
  }));
}

/** Every string a chord sounds, as single notes. */
function readChord(element: Element, shapes: ChordShape[]): SongPackNote[] {
  const time = num(element, "time", Number.NaN);
  if (!Number.isFinite(time)) return [];
  const shape = shapes[num(element, "chordId", -1)];
  const chordFlags: ChordFlags = {
    palmMute: flag(element, "palmMute"),
    mute: flag(element, "fretHandMute"),
    accent: flag(element, "accent"),
  };
  const name = shape?.name || undefined;

  const written = childrenNamed(element, "chordNote")
    .map((note) => readNote(note, name, chordFlags))
    .filter((note): note is SongPackNote => note !== null);
  if (written.length > 0) return written;

  // A chord without its notes written out is played as its shape.
  if (!shape) return [];
  return shape.frets.flatMap((fret, string) =>
    fret < 0 ? [] : [{ time, string, fret, sustain: 0, ...(name ? { chord: name } : {}), ...(chordFlags.palmMute ? { palmMute: true } : {}), ...(chordFlags.mute ? { mute: true } : {}), ...(chordFlags.accent ? { accent: true } : {}) }],
  );
}

/** What one level (or the full transcription) plays, chords spelled out. */
function readTrack(track: Element, shapes: ChordShape[]): SongPackNote[] {
  const notes = listOf(track, "notes", "note")
    .map((note) => readNote(note))
    .filter((note): note is SongPackNote => note !== null);
  const chords = listOf(track, "chords", "chord").flatMap((chord) => readChord(chord, shapes));
  return [...notes, ...chords].sort((a, b) => a.time - b.time || a.string - b.string);
}

function fullArrangementNotes(song: Element, shapes: ChordShape[]): SongPackNote[] {
  const levels = listOf(song, "levels", "level")
    .map((level) => ({ difficulty: num(level, "difficulty"), notes: readTrack(level, shapes) }))
    .sort((a, b) => a.difficulty - b.difficulty);

  if (levels.every((level) => level.notes.length === 0)) {
    const transcription = child(song, "transcriptionTrack");
    return transcription ? readTrack(transcription, shapes) : [];
  }

  const top = levels[levels.length - 1];
  const phrases = listOf(song, "phrases", "phrase").map((phrase) => num(phrase, "maxDifficulty"));
  const iterations = listOf(song, "phraseIterations", "phraseIteration")
    .map((iteration) => ({ time: num(iteration, "time"), phraseId: num(iteration, "phraseId", -1) }))
    .sort((a, b) => a.time - b.time);
  if (iterations.length === 0) return top.notes;

  const levelAtMost = (difficulty: number) => {
    for (let i = levels.length - 1; i >= 0; i--) {
      if (levels[i].difficulty <= difficulty) return levels[i];
    }
    return levels[0];
  };

  const notes: SongPackNote[] = [];
  iterations.forEach((iteration, i) => {
    const maxDifficulty = phrases[iteration.phraseId];
    const level = maxDifficulty === undefined ? top : levelAtMost(maxDifficulty);
    const from = i === 0 ? -Infinity : iteration.time;
    const to = i === iterations.length - 1 ? Infinity : iterations[i + 1].time;
    for (const note of level.notes) {
      if (note.time >= from && note.time < to) notes.push(note);
    }
  });
  return notes;
}

const KNOWN_PARTS: Record<string, string> = { lead: "Lead", rhythm: "Rhythm", combo: "Combo", bass: "Bass" };

/**
 * The part's name as the track picker shows it. Editors write their own
 * labels ("PART REAL_GUITAR_22"), so a plain Lead / Rhythm / Bass is looked
 * for first: in the label itself, in the part's path flags, in the file name
 * (song_rhythm.xml), and only then in the editor's own naming.
 */
function partName(label: string, properties: Element | null, kind: SongPackPart["kind"], fileName?: string): string {
  const fromLabel = /^(lead|rhythm|combo|bass)\b/i.exec(label);
  if (fromLabel) return label;
  if (properties) {
    if (flag(properties, "pathBass")) return "Bass";
    if (flag(properties, "pathLead")) return "Lead";
    if (flag(properties, "pathRhythm")) return "Rhythm";
  }
  const fromFile = /(?:^|[_\s-])(lead|rhythm|combo|bass)(?:\d*)(?:_rs2)?\.xml$/i.exec(fileName ?? "");
  if (fromFile) return KNOWN_PARTS[fromFile[1].toLowerCase()];
  if (/real_bass/i.test(label)) return "Bass";
  if (/real_guitar/i.test(label)) return "Guitar";
  const readable = label.replace(/_/g, " ").trim();
  return readable || (kind === "bass" ? "Bass" : "Guitar");
}

/**
 * One arrangement XML → its part, or null when the file is something else:
 * lyrics, stage lights, a part with no notes, or not an arrangement at all.
 * The file name, when given, only helps name the part.
 */
export function parseArrangementXml(text: string, fileName?: string): ArrangementXmlPart | null {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const song = doc.documentElement;
  if (!song || song.tagName !== "song" || doc.getElementsByTagName("parsererror").length > 0) return null;

  const name = textOf(song, "arrangement");
  if (/vocals|showlights/i.test(name)) return null;

  const properties = child(song, "arrangementProperties");
  const kind: SongPackPart["kind"] = /bass/i.test(name) || (properties && flag(properties, "pathBass")) ? "bass" : "guitar";
  const stringCount = kind === "bass" ? BASS_STRINGS : STRINGS;

  const beats: SongPackBeat[] = listOf(song, "ebeats", "ebeat")
    .map((beat) => ({ time: num(beat, "time", Number.NaN), bar: num(beat, "measure", -1) >= 0 }))
    .filter((beat) => Number.isFinite(beat.time))
    .sort((a, b) => a.time - b.time);

  const sections: SongPackSection[] = listOf(song, "sections", "section")
    .map((section) => ({ name: (section.getAttribute("name") ?? "").trim(), time: num(section, "startTime", Number.NaN) }))
    .filter((section) => Number.isFinite(section.time));

  const notes = fullArrangementNotes(song, readChordShapes(song)).filter((note) => note.string < stringCount);
  if (notes.length === 0 || beats.length < 2) return null;

  const tuningElement = child(song, "tuning");
  const tuning = Array.from({ length: stringCount }, (_, string) => (tuningElement ? num(tuningElement, `string${string}`) : 0));
  const capo = Math.max(0, Number(textOf(song, "capo")) || 0);
  const lastTime = Math.max(...notes.map((note) => note.time + note.sustain), beats[beats.length - 1].time);

  return {
    name: partName(name, properties, kind, fileName),
    kind,
    stringCount,
    tuning,
    capo,
    beats,
    sections,
    notes,
    title: textOf(song, "title"),
    artist: textOf(song, "artistName"),
    lengthSec: Number(textOf(song, "songLength")) || lastTime,
  };
}

/** The parts of one song → the tab the desktop app stores, lead first. */
export function buildSongPackTab(parts: readonly ArrangementXmlPart[]): Omit<SongPackTab, "audioTrackId"> {
  const rank = (part: ArrangementXmlPart) => {
    const at = PART_ORDER.findIndex((key) => part.name.toLowerCase().startsWith(key));
    return at === -1 ? PART_ORDER.length : at;
  };
  const sorted = [...parts].sort((a, b) => rank(a) - rank(b));

  // Two arrangements can share a name (a second lead): the track picker needs them apart.
  const seen = new Map<string, number>();
  const named = sorted.map((part) => {
    const count = (seen.get(part.name) ?? 0) + 1;
    seen.set(part.name, count);
    return count > 1 ? { ...part, name: `${part.name} ${count}` } : part;
  });

  const titled = named.find((part) => part.title) ?? named[0];
  return {
    format: 1,
    title: titled?.title ?? "",
    artist: titled?.artist ?? "",
    lengthSec: Math.max(0, ...named.map((part) => part.lengthSec || 0)),
    parts: named.map(({ name, kind, stringCount, tuning, capo, beats, sections, notes }) => ({
      name, kind, stringCount, tuning, capo, beats, sections, notes,
    })),
  };
}
