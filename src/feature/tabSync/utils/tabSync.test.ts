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
  shiftedBy,
  stateFromAlignment,
  syncMap,
  tabTempoState,
  withoutPin,
  withPoint,
} from "./syncState";
import { buildTabTimeline, stringLabels } from "./tabTimeline";
import { timeStretch } from "./timeStretch";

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
