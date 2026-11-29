// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { buildSongPackTab, isArrangementXml, parseArrangementXml } from "./arrangementXml";
import { packToTab } from "./packToTab";

// Every chart here is written by hand for these tests: a made-up song, not an export of a real one.

/** Two bars of 4/4 at 120 BPM, starting one second in. */
const EBEATS = `
  <ebeats count="8">
    <ebeat time="1.000" measure="1" />
    <ebeat time="1.500" measure="-1" />
    <ebeat time="2.000" measure="-1" />
    <ebeat time="2.500" measure="-1" />
    <ebeat time="3.000" measure="2" />
    <ebeat time="3.500" measure="-1" />
    <ebeat time="4.000" measure="-1" />
    <ebeat time="4.500" measure="-1" />
  </ebeats>`;

const song = (body: string, { arrangement = "Lead", extra = "" } = {}) => `<?xml version="1.0" encoding="utf-8"?>
<song version="7">
  <title>Test Song</title>
  <arrangement>${arrangement}</arrangement>
  <songLength>6.000</songLength>
  <tuning string0="-2" string1="0" string2="0" string3="0" string4="0" string5="0" />
  <capo>2</capo>
  <artistName>Test Band</artistName>
  ${extra}
  ${EBEATS}
  <sections count="2">
    <section name="intro" number="1" startTime="1.000" />
    <section name="verse" number="1" startTime="3.000" />
  </sections>
  ${body}
</song>`;

const oneLevel = (notes: string, chords = "") => `
  <levels count="1">
    <level difficulty="0">
      <notes>${notes}</notes>
      <chords>${chords}</chords>
    </level>
  </levels>`;

describe("isArrangementXml", () => {
  it("recognises the extension in any case", () => {
    expect(isArrangementXml("Song_lead.XML")).toBe(true);
    expect(isArrangementXml("song.gp5")).toBe(false);
    expect(isArrangementXml(undefined)).toBe(false);
  });
});

describe("parseArrangementXml", () => {
  it("reads the song, its tuning, capo, beat grid and sections", () => {
    const part = parseArrangementXml(song(oneLevel(`<note time="1.000" string="0" fret="3" sustain="0" />`)));

    expect(part).toMatchObject({
      name: "Lead",
      kind: "guitar",
      stringCount: 6,
      tuning: [-2, 0, 0, 0, 0, 0],
      capo: 2,
      title: "Test Song",
      artist: "Test Band",
      lengthSec: 6,
    });
    expect(part?.beats).toHaveLength(8);
    expect(part?.beats.filter((beat) => beat.bar).map((beat) => beat.time)).toEqual([1, 3]);
    expect(part?.sections).toEqual([{ name: "intro", time: 1 }, { name: "verse", time: 3 }]);
  });

  it("keeps what each note is played with", () => {
    const part = parseArrangementXml(song(oneLevel(`
      <note time="1.000" string="2" fret="5" sustain="0.500" hammerOn="1" palmMute="1" slideTo="7" />
      <note time="2.000" string="3" fret="7" sustain="0" pullOff="1" harmonic="1" accent="1" vibrato="80" />
      <note time="2.500" string="4" fret="9" sustain="0.400" bend="1">
        <bendValues count="2">
          <bendValue time="2.600" step="1.000" />
          <bendValue time="2.800" step="0.000" />
        </bendValues>
      </note>
      <note time="3.000" string="5" fret="12" sustain="0" harmonicPinch="1" mute="1" tap="1" slideUnpitchTo="3" />
    `)));

    expect(part?.notes).toEqual([
      { time: 1, string: 2, fret: 5, sustain: 0.5, hammerOn: true, palmMute: true, slideTo: 7 },
      { time: 2, string: 3, fret: 7, sustain: 0, pullOff: true, harmonic: true, accent: true, vibrato: true },
      { time: 2.5, string: 4, fret: 9, sustain: 0.4, bends: [{ time: 2.6, step: 1 }] },
      { time: 3, string: 5, fret: 12, sustain: 0, pinchHarmonic: true, mute: true, tap: true, slideUnpitchTo: 3 },
    ]);
  });

  it("takes the bend height off the note when no bend curve is written", () => {
    const part = parseArrangementXml(song(oneLevel(`<note time="1.000" string="2" fret="7" sustain="0.5" bend="2" />`)));
    expect(part?.notes[0].bends).toEqual([{ time: 1, step: 2 }]);
  });

  it("spells chords out into their strings, from the written notes or from the shape", () => {
    const shapes = `
      <chordTemplates count="2">
        <chordTemplate chordName="G5" displayName="G5" fret0="3" fret1="5" fret2="5" fret3="-1" fret4="-1" fret5="-1" />
        <chordTemplate chordName="" displayName="E" fret0="0" fret1="2" fret2="-1" fret3="-1" fret4="-1" fret5="-1" />
      </chordTemplates>`;
    const part = parseArrangementXml(song(oneLevel("", `
      <chord time="1.000" chordId="0" palmMute="1">
        <chordNote time="1.000" string="0" fret="3" sustain="0.25" />
        <chordNote time="1.000" string="1" fret="5" sustain="0.25" />
      </chord>
      <chord time="3.000" chordId="1" fretHandMute="1" />
    `), { extra: shapes }));

    expect(part?.notes).toEqual([
      { time: 1, string: 0, fret: 3, sustain: 0.25, chord: "G5", palmMute: true },
      { time: 1, string: 1, fret: 5, sustain: 0.25, chord: "G5", palmMute: true },
      { time: 3, string: 0, fret: 0, sustain: 0, chord: "E", mute: true },
      { time: 3, string: 1, fret: 2, sustain: 0, chord: "E", mute: true },
    ]);
  });

  it("plays every phrase at the highest level it reaches", () => {
    const body = `
      <phrases count="2">
        <phrase maxDifficulty="0" name="intro" />
        <phrase maxDifficulty="1" name="riff" />
      </phrases>
      <phraseIterations count="2">
        <phraseIteration time="1.000" phraseId="0" />
        <phraseIteration time="3.000" phraseId="1" />
      </phraseIterations>
      <levels count="2">
        <level difficulty="0">
          <notes>
            <note time="1.000" string="0" fret="1" sustain="0" />
            <note time="3.000" string="0" fret="2" sustain="0" />
          </notes>
        </level>
        <level difficulty="1">
          <notes>
            <note time="1.500" string="0" fret="9" sustain="0" />
            <note time="3.000" string="1" fret="3" sustain="0" />
            <note time="3.500" string="1" fret="5" sustain="0" />
          </notes>
        </level>
      </levels>`;
    const part = parseArrangementXml(song(body));

    // The intro only goes up to level 0; the riff is taken whole from level 1.
    expect(part?.notes.map((note) => [note.time, note.string, note.fret])).toEqual([
      [1, 0, 1],
      [3, 1, 3],
      [3.5, 1, 5],
    ]);
  });

  it("falls back to the transcription when no level holds notes", () => {
    const body = `
      <transcriptionTrack difficulty="-1">
        <notes><note time="1.000" string="1" fret="4" sustain="0" /></notes>
      </transcriptionTrack>
      <levels count="0" />`;
    expect(parseArrangementXml(song(body))?.notes).toEqual([{ time: 1, string: 1, fret: 4, sustain: 0 }]);
  });

  it("reads a bass part on four strings", () => {
    const part = parseArrangementXml(song(oneLevel(`
      <note time="1.000" string="0" fret="3" sustain="0" />
      <note time="2.000" string="5" fret="3" sustain="0" />
    `), { arrangement: "Bass" }));

    expect(part).toMatchObject({ kind: "bass", stringCount: 4, tuning: [-2, 0, 0, 0] });
    expect(part?.notes).toHaveLength(1);
  });

  it("tells a bass part by its path when the name does not say", () => {
    const part = parseArrangementXml(song(oneLevel(`<note time="1.000" string="0" fret="3" sustain="0" />`), {
      arrangement: "Low part",
      extra: `<arrangementProperties pathLead="0" pathRhythm="0" pathBass="1" />`,
    }));
    expect(part?.kind).toBe("bass");
  });

  it("names a part plainly when the editor wrote its own label", () => {
    const notes = oneLevel(`<note time="1.000" string="0" fret="3" sustain="0" />`);
    const named = (arrangement: string, fileName?: string, extra = "") =>
      parseArrangementXml(song(notes, { arrangement, extra }), fileName)?.name;

    expect(named("Lead 2")).toBe("Lead 2");
    expect(named("PART REAL_GUITAR", undefined, `<arrangementProperties pathLead="0" pathRhythm="1" pathBass="0" />`)).toBe("Rhythm");
    expect(named("PART REAL_GUITAR", "anthem_rhythm.xml")).toBe("Rhythm");
    expect(named("PART REAL_GUITAR", "PART REAL_GUITAR_lead_RS2.xml")).toBe("Lead");
    expect(named("PART REAL_GUITAR_22", "PART REAL_GUITAR_22.xml")).toBe("Guitar");
    expect(named("PART REAL_BASS_22")).toBe("Bass");
    expect(named("Chords_Only")).toBe("Chords Only");
  });

  it("returns null for anything that is not a playable part", () => {
    expect(parseArrangementXml(`<vocals count="1"><vocal time="1" note="60" length="1" lyric="la" /></vocals>`)).toBeNull();
    expect(parseArrangementXml(`<showlights count="0" />`)).toBeNull();
    expect(parseArrangementXml(song(oneLevel(""), { arrangement: "Vocals" }))).toBeNull();
    expect(parseArrangementXml(song(oneLevel("")))).toBeNull();
    expect(parseArrangementXml("<song><title>broken")).toBeNull();
    expect(parseArrangementXml("not xml at all")).toBeNull();
  });
});

describe("buildSongPackTab", () => {
  const partNamed = (arrangement: string) =>
    parseArrangementXml(song(oneLevel(`<note time="1.000" string="0" fret="3" sustain="0" />`), { arrangement }))!;

  it("puts lead first and tells two parts with one name apart", () => {
    const tab = buildSongPackTab([partNamed("Bass"), partNamed("Rhythm"), partNamed("Lead"), partNamed("Lead")]);

    expect(tab.parts.map((part) => part.name)).toEqual(["Lead", "Lead 2", "Rhythm", "Bass"]);
    expect(tab).toMatchObject({ format: 1, title: "Test Song", artist: "Test Band", lengthSec: 6 });
    expect(tab.parts[0]).not.toHaveProperty("title");
  });

  it("gives a tab the session can play, lined up with the recording", () => {
    const part = parseArrangementXml(song(oneLevel(`
      <note time="1.000" string="0" fret="3" sustain="0" />
      <note time="3.000" string="1" fret="5" sustain="0" />
    `)))!;
    const { parsed, alignment } = packToTab({ ...buildSongPackTab([part]), audioTrackId: null });

    expect(parsed.tempo).toBe(120);
    expect(parsed.tracks[0].measures).toHaveLength(2);
    expect(alignment.offsetMs).toBe(1000);
  });
});
