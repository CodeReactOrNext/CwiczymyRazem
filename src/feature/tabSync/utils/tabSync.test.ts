import { describe, expect, it } from "vitest";

import {
  beatTimes,
  secAtBeat,
  SYNTH_RATE,
  synthRecording,
  synthTab,
} from "../testing/synthBand";
import { buildPeaks, detectOnsets, nearestOnset } from "./recordingFeatures";
import { barHealth, followBars, initialGuess } from "./syncFit";
import {
  alignmentFromState,
  isPinned,
  placeByEar,
  shiftedBy,
  stateFromAlignment,
  syncMap,
  tabTempoState,
  withoutPin,
  withPoint,
} from "./syncState";
import { buildTabTimeline, stringLabels } from "./tabTimeline";
import { timeStretch } from "./timeStretch";
import { syncWholeSong } from "./wholeSongSync";

describe("buildTabTimeline", () => {
  it("counts bars by their beats and keeps sections and tempo changes", () => {
    const parsed = synthTab(4, 100, (bar) =>
      bar === 2 ? { section: "Chorus", tempoChange: 0.5 } : {},
    );
    const timeline = buildTabTimeline(parsed);
    expect(timeline.bars.map((bar) => bar.startBeat)).toEqual([0, 4, 8, 12]);
    expect(timeline.totalBeats).toBe(16);
    expect(timeline.bars[2]).toMatchObject({ section: "Chorus", ratio: 0.5 });
    expect(timeline.bars[3].ratio).toBe(0.5);
    expect(timeline.parts).toHaveLength(1);
    expect(timeline.parts[0].labels).toEqual(["e", "B", "G", "D", "A", "E"]);
    expect(timeline.checkpoints[1]).toEqual([4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5]);
  });

  it("leaves vocals out of the moments a recording is checked against", () => {
    const parsed = synthTab(1);
    parsed.tracks.push({
      name: "Voice",
      trackType: "vocals",
      pan: 0,
      stringCount: 0,
      measures: [
        {
          timeSignature: [4, 4],
          beats: [
            { duration: 0.25, notes: [{ string: 1, fret: 0 }] },
            { duration: 3.75, notes: [] },
          ],
        },
      ],
    } as never);
    const timeline = buildTabTimeline(parsed);
    expect(timeline.checkpoints[0]).not.toContain(0.25);
  });

  it("names a drop tuning's strings", () => {
    expect(stringLabels([64, 59, 55, 50, 45, 38])).toEqual([
      "E",
      "B",
      "G",
      "D",
      "A",
      "D",
    ]);
  });
});

describe("sync state", () => {
  const timeline = buildTabTimeline(synthTab(8, 120));

  it("moves bar 1 and pins later bars inside 20–400 BPM", () => {
    let state = tabTempoState(timeline, 2);
    state = withPoint(state, 16, 9.5);
    expect(isPinned(state, 16)).toBe(true);
    expect(syncMap(state).secForBeat(16)).toBeCloseTo(9.5, 6);
    // Thrown past bar 1, it stops at the fastest tempo allowed.
    const thrown = withPoint(state, 16, 0);
    expect(syncMap(thrown).bpmAtBeat(1)).toBeLessThanOrEqual(400.0001);
  });

  it("keeps the band's tempo when the only pin is let go", () => {
    let state = tabTempoState(timeline, 1);
    state = withPoint(state, 8, 1 + (8 * 60) / 110);
    const released = withoutPin(state, 8);
    expect(released.anchors).toHaveLength(0);
    expect(released.bpm).toBeCloseTo(110, 4);
  });

  it("shifts every pin with the whole tab", () => {
    const state = shiftedBy(withPoint(tabTempoState(timeline, 1), 12, 7), 0.25);
    expect(state.offsetSec).toBeCloseTo(1.25);
    expect(state.anchors[0].sec).toBeCloseTo(7.25);
  });

  it("saves the tab's tempo as nominal and reads a lone end pin back as a tempo", () => {
    const state = { offsetSec: 1.5, bpm: 116, anchors: [] };
    const saved = alignmentFromState(state, timeline);
    expect(saved.sourceBpm).toBe(120);
    expect(saved.tempoAnchors).toHaveLength(1);
    const map = syncMap(stateFromAlignment(saved, timeline.totalBeats));
    expect(map.secForBeat(10)).toBeCloseTo(1.5 + (10 * 60) / 116, 3);
    expect(stateFromAlignment(saved, timeline.totalBeats).anchors).toHaveLength(
      0,
    );
  });

  it("follows a tempo the file changes mid-song", () => {
    const slow = buildTabTimeline(
      synthTab(4, 120, (bar) =>
        bar >= 2 ? { tempoChange: bar === 2 ? 0.5 : undefined } : {},
      ),
    );
    const map = syncMap(tabTempoState(slow, 0));
    expect(map.secForBeat(8)).toBeCloseTo(4, 6);
    expect(map.secForBeat(12)).toBeCloseTo(8, 6);
  });
});

describe("recording features", () => {
  const times = beatTimes(1.25, new Array(32).fill(118));
  const samples = synthRecording(times);

  it("finds hits within a few milliseconds", () => {
    const onsets = detectOnsets(samples, SYNTH_RATE);
    let found = 0;
    for (let k = 0; k < 32; k++) {
      const hit = nearestOnset(onsets, times[k], 0.01);
      if (hit) found++;
    }
    expect(found).toBeGreaterThanOrEqual(30);
  });

  it("draws a waveform scaled to the loudest moment", () => {
    const peaks = buildPeaks(samples, SYNTH_RATE);
    expect(Math.max(...peaks.peak)).toBeCloseTo(1, 5);
    expect(peaks.coarsePeak.length).toBeLessThan(peaks.peak.length);
  });
});

describe("fitting the tab to a band", () => {
  // 24 bars: 116 BPM, creeping to 119, a rushed chorus at 123, then a held chord.
  const tempos: number[] = [];
  for (let k = 0; k < 96; k++)
    tempos.push(k < 32 ? 116 : k < 64 ? 116 + ((k - 32) / 32) * 3 : 123);
  const times = beatTimes(3.2, tempos);
  const samples = synthRecording(times, { silentFromBeat: 92, tail: 3 });
  const onsets = detectOnsets(samples, SYNTH_RATE);
  const timeline = buildTabTimeline(synthTab(24, 120));

  it("guesses bar 1 and the band's tempo", () => {
    const guess = initialGuess(timeline, onsets);
    expect(Math.abs(guess.offsetSec - 3.2)).toBeLessThan(0.012);
    expect(Math.abs(guess.bpm - 116)).toBeLessThan(1);
    const health = barHealth(timeline, syncMap(guess), onsets);
    expect(health.slice(0, 4).every((fit) => fit === "ok")).toBe(true);
    expect(health.slice(16, 22).some((fit) => fit === "off")).toBe(true);
  });

  it("follows the band to the held chord and stops there", () => {
    const guess = initialGuess(timeline, onsets);
    const { state, stoppedAt } = followBars(timeline, onsets, guess, new Set());
    expect(stoppedAt).toBe(23);
    const map = syncMap(state);
    for (let bar = 0; bar < 23; bar++) {
      expect(
        Math.abs(map.secForBeat(bar * 4) - secAtBeat(times, bar * 4)),
      ).toBeLessThan(0.015);
    }
    expect(state.anchors.length).toBeLessThan(16);
    const health = barHealth(timeline, map, onsets);
    expect(health.slice(0, 22).filter((fit) => fit === "off")).toHaveLength(0);
  });

  it("keeps a pin the player placed", () => {
    const guess = initialGuess(timeline, onsets);
    const pinned = withPoint(guess, 40, secAtBeat(times, 40) + 0.004);
    const { state } = followBars(timeline, onsets, pinned, new Set([40]));
    expect(state.anchors.find((anchor) => anchor.beat === 40)?.sec).toBeCloseTo(
      secAtBeat(times, 40) + 0.004,
      6,
    );
  });
});

describe("timeStretch", () => {
  it("halves the speed without moving the pitch", () => {
    const n = SYNTH_RATE * 2;
    const tone = new Float32Array(n);
    for (let i = 0; i < n; i++)
      tone[i] = Math.sin((2 * Math.PI * 220 * i) / SYNTH_RATE);
    const slow = timeStretch(tone, 0.5, SYNTH_RATE);
    expect(slow.length).toBe(n * 2);
    let crossings = 0;
    for (let i = SYNTH_RATE; i < SYNTH_RATE * 2; i++)
      if (slow[i - 1] < 0 && slow[i] >= 0) crossings++;
    expect(Math.abs(crossings - 220)).toBeLessThanOrEqual(3);
  });
});

describe("placeByEar", () => {
  // 120 BPM from 0 s; the file slows to half at bar 3 (beat 8), a guess nobody placed.
  const guess = {
    offsetSec: 0,
    bpm: 120,
    anchors: [
      { beat: 8, sec: 4 },
      { beat: 16, sec: 12 },
    ],
  };

  it("moves the whole tab with bar 1 while nothing else is placed", () => {
    expect(placeByEar(guess, 0, 5, new Set())).toEqual({
      offsetSec: 5,
      bpm: 120,
      anchors: [
        { beat: 8, sec: 9 },
        { beat: 16, sec: 17 },
      ],
    });
  });

  it("carries the tab's later tempo changes on at the speed just played", () => {
    // Bar 2 comes at 2.2 s instead of 2: the band is 10% slower.
    const state = placeByEar(guess, 4, 2.2, new Set([0]));
    const secs = state.anchors.map((anchor) => anchor.sec);
    expect(state.anchors.map((anchor) => anchor.beat)).toEqual([4, 8, 16]);
    expect(secs[0]).toBeCloseTo(2.2);
    expect(secs[1]).toBeCloseTo(4.4);
    expect(secs[2]).toBeCloseTo(13.2);
  });

  it("stretches a change between two placed beats and leaves those alone", () => {
    const placed = {
      ...guess,
      anchors: [...guess.anchors, { beat: 20, sec: 16 }],
    };
    const state = placeByEar(placed, 4, 3, new Set([0, 20]));
    const at = (beat: number) =>
      state.anchors.find((anchor) => anchor.beat === beat)?.sec ?? NaN;
    expect(at(20)).toBe(16);
    // 2 s after beat 4 of the 14 left until beat 20, now of 13.
    expect(at(8)).toBeCloseTo(3 + 13 * (2 / 14));
  });

  it("replaces a beat placed before instead of adding a second one", () => {
    const once = placeByEar(guess, 4, 2.2, new Set([0]));
    const twice = placeByEar(once, 4, 2, new Set([0, 4]));
    expect(twice.anchors.filter((anchor) => anchor.beat === 4)).toHaveLength(1);
    expect(twice.anchors[1].sec).toBeCloseTo(4);
  });
});

describe("syncWholeSong", () => {
  // Forty bars at 120 in the tab; the band plays them from 6.2 s, around 117
  // and never quite steady. Which eighths have a note is a coin toss: in a
  // pattern that comes round again any bar would do as bar 1.
  let seed = 5;
  const toss = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const timeline = buildTabTimeline(
    synthTab(40, 120, () => ({
      beats: Array.from({ length: 8 }, () => ({
        duration: 0.5,
        notes: toss() > 0.35 ? [{ string: 6, fret: 0 }] : [],
      })),
    })),
  );
  const bpmAt = (beat: number) => 117 + 2 * Math.sin(beat / 25);
  const start = 6.2;
  const times = beatTimes(
    start,
    Array.from({ length: timeline.totalBeats }, (_, beat) => bpmAt(beat)),
  );
  const hitsFrom = (beat: number) =>
    timeline.checkpoints
      .flat()
      .filter((at) => at >= beat)
      .map((at) => ({ t: secAtBeat(times, at), s: 0.6 }));
  // A count-in, then eight bars only the missing guitar would play.
  const onsets = [
    ...[0.5, 1.0, 1.5, 2.0].map((t) => ({ t, s: 1 })),
    ...hitsFrom(32),
  ];

  it("follows a band that breathes, through bars with nothing to hear", () => {
    const state = syncWholeSong(timeline, onsets, 92);
    const map = syncMap(state);
    for (let beat = 32; beat <= timeline.totalBeats; beat += 4)
      expect(
        Math.abs(map.secForBeat(beat) - secAtBeat(times, beat)),
      ).toBeLessThan(0.02);
    expect(Math.abs(state.offsetSec - start)).toBeLessThan(0.4);
    // The eight silent bars can't be judged; of the other 32 nearly all are in sync.
    const fits = barHealth(timeline, map, onsets);
    expect(fits.filter((fit) => fit === "ok").length).toBeGreaterThan(25);
    // Pins only where the speed changes, not one a bar.
    expect(state.anchors.length).toBeLessThan(30);
  });

  it("goes through the beats a person placed", () => {
    const placed = [
      { beat: 0, sec: start },
      { beat: 64, sec: secAtBeat(times, 64) },
    ];
    const state = syncWholeSong(timeline, onsets, 92, placed);
    expect(state.offsetSec).toBeCloseTo(start, 3);
    expect(state.anchors.find((anchor) => anchor.beat === 64)).toEqual(
      placed[1],
    );
    // Put a beat late, the whole song moves with it.
    const late = syncWholeSong(timeline, onsets, 92, [
      { beat: 64, sec: secAtBeat(times, 65) },
    ]);
    expect(syncMap(late).secForBeat(80)).toBeGreaterThan(
      secAtBeat(times, 80.5),
    );
  });

  it("leaves the tab at its own tempo with nothing to hear", () => {
    expect(syncWholeSong(timeline, [], 92)).toEqual(tabTempoState(timeline, 0));
  });
});
