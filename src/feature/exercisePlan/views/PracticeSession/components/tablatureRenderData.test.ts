import { fingerPairDyadsExercise } from "feature/exercisePlan/data/exerises/fingerPairDyads/fingerPairDyads";
import { describe, expect, it } from "vitest";

import { beamGroupLength, buildTablatureRenderData } from "./tablatureRenderData";

describe("buildTablatureRenderData fingering", () => {
  it("carries each note's finger through to the board", () => {
    const data = buildTablatureRenderData(fingerPairDyadsExercise.tablature);
    const firstBar = data.renderBeats.slice(0, 4);

    expect(firstBar.map((beat) => beat.notes.map((n) => [n.string, n.fret, n.finger]))).toEqual([
      [[6, 5, 1], [5, 7, 3]],
      [[6, 6, 2], [5, 8, 4]],
      [[6, 5, 1], [5, 7, 3]],
      [[6, 6, 2], [5, 8, 4]],
    ]);
  });

  it("leaves notes without fingering unmarked", () => {
    const data = buildTablatureRenderData([
      { timeSignature: [4, 4], beats: [{ duration: 1, notes: [{ string: 1, fret: 3 }] }] },
    ]);

    expect(data.renderBeats[0].notes[0].finger).toBeUndefined();
  });
});

describe("buildTablatureRenderData ties", () => {
  const data = buildTablatureRenderData([
    { timeSignature: [4, 4], beats: [{ duration: 2, notes: [{ string: 3, fret: 5 }] }, { duration: 2, notes: [], ties: [{ string: 3, fret: 5 }] }] },
    { timeSignature: [4, 4], beats: [{ duration: 1, notes: [], ties: [{ string: 3, fret: 5 }] }, { duration: 3, notes: [] }] },
  ]);
  const [picked, held, overBar, rest] = data.renderBeats;

  it("draws a beat that holds a note on as sound, not a rest", () => {
    expect(held.isRest).toBe(false);
    expect(held.notes).toEqual([]);
    expect(rest.isRest).toBe(true);
  });

  it("knows which picked note a tie holds, through the bar line", () => {
    expect(held.ties[0]).toMatchObject({ string: 3, fret: 5, originKey: picked.notes[0].noteKey, opensBar: false });
    expect(overBar.ties[0]).toMatchObject({ originKey: picked.notes[0].noteKey, opensBar: true });
    expect(overBar.ties[0].noteY).toBe(picked.notes[0].noteY);
  });
});

describe("buildTablatureRenderData dynamics", () => {
  const bar = (...levels: (number | undefined)[]) =>
    buildTablatureRenderData([
      {
        timeSignature: [4, 4],
        beats: levels.map((dynamics) => ({ duration: 1, notes: [{ string: 1, fret: 3, dynamics }] })),
      },
    ]).hasDynamics;

  it("has none where every note is as loud as the next", () => {
    expect(bar(0.8, 0.8, 0.8, 0.8)).toBe(false);
    expect(bar(undefined, undefined)).toBe(false);
    expect(buildTablatureRenderData([]).hasDynamics).toBe(false);
  });

  it("has them where the loudness changes", () => {
    expect(bar(0.4, 0.8)).toBe(true);
    // A note that says nothing plays at full.
    expect(bar(0.8, undefined)).toBe(true);
  });
});

describe("buildTablatureRenderData rhythm", () => {
  const note = [{ string: 5, fret: 0 }];

  it("draws triplet eighths as beamed eighths, one bracket and one beam per three", () => {
    const data = buildTablatureRenderData([
      { timeSignature: [2, 4], beats: Array.from({ length: 6 }, () => ({ duration: 0.333, notes: note })) },
    ]);

    expect(data.renderBeats.map((b) => [b.writtenDuration, b.tuplet, b.beamRight2])).toEqual(
      Array.from({ length: 6 }, () => [0.5, 3, false]),
    );
    // 0.999 of a beat still closes the group: the beam breaks between the triplets.
    expect(data.renderBeats.map((b) => b.beamRight)).toEqual([true, true, false, true, true, false]);
    expect(data.tupletGroups.map((g) => [g.num, +g.x1.toFixed(3), +g.x2.toFixed(3)])).toEqual([
      [3, 0, 0.999],
      [3, 0.999, 1.998],
    ]);
    // One beam over exactly each three: the number alone, from the first stem to the last.
    expect(data.tupletGroups.map((g) => g.beam && [+g.beam.x1.toFixed(3), +g.beam.x2.toFixed(3)])).toEqual([
      [0, 0.666],
      [0.999, 1.665],
    ]);
  });

  it("keeps the bracket where no single beam holds the group", () => {
    const rest = { duration: 0.333, notes: [] };
    const eighth = { duration: 0.333, notes: note };
    const quarter = { duration: 0.667, notes: note };
    const groups = (beats: { duration: number; notes: typeof note }[]) =>
      buildTablatureRenderData([{ timeSignature: [2, 4], beats }]).tupletGroups;

    // Quarter-note triplets have no beam at all.
    expect(groups([quarter, quarter, quarter]).map((g) => [g.num, g.beam])).toEqual([[3, undefined]]);
    // A rest breaks it.
    expect(groups([eighth, rest, eighth, eighth, eighth, eighth])[0].beam).toBeUndefined();
  });

  it("marks dotted values and beams a dotted eighth to its sixteenth", () => {
    const data = buildTablatureRenderData([
      { timeSignature: [4, 4], beats: [
        { duration: 0.75, notes: note },
        { duration: 0.25, notes: note },
        { duration: 3, notes: note },
      ] },
    ]);

    expect(data.renderBeats.map((b) => [b.writtenDuration, b.dots])).toEqual([[0.5, 1], [0.25, 0], [2, 1]]);
    expect(data.renderBeats[0].beamRight).toBe(true);
    expect(data.renderBeats[0].beamRight2).toBe(false);
    expect(data.tupletGroups).toEqual([]);
  });
});

describe("finger pair dyads", () => {
  it("climbs from E+A to B+e and back, one string pair per bar", () => {
    const lowerStrings = (fingerPairDyadsExercise.tablature ?? []).map(
      (bar) => bar.beats[0].notes[0].string,
    );

    expect(lowerStrings).toEqual([6, 5, 4, 3, 2, 3, 4, 5]);
  });
});

describe("buildTablatureRenderData beams", () => {
  const note = [{ string: 5, fret: 0 }];
  const run = (duration: number, length: number) => Array.from({ length }, () => ({ duration, notes: note }));

  it("groups a bar of sixteenths by the beat, four to a beam", () => {
    const data = buildTablatureRenderData([{ timeSignature: [4, 4], beats: run(0.25, 16) }]);

    const breaks = data.renderBeats.flatMap((b, i) => (b.beamRight ? [] : [i]));
    expect(breaks).toEqual([3, 7, 11, 15]);
    expect(data.renderBeats.map((b) => b.beamRight2)).toEqual(data.renderBeats.map((b) => b.beamRight));
  });

  it("beams eighths in pairs in 4/4 and in threes in 6/8", () => {
    const common = buildTablatureRenderData([{ timeSignature: [4, 4], beats: run(0.5, 8) }]);
    const compound = buildTablatureRenderData([{ timeSignature: [6, 8], beats: run(0.5, 6) }]);

    expect(common.renderBeats.map((b) => b.beamRight)).toEqual([true, false, true, false, true, false, true, false]);
    expect(compound.renderBeats.map((b) => b.beamRight)).toEqual([true, true, false, true, true, false]);
  });

  it("keeps a beam that runs off the beat until the next one", () => {
    // Eighth, quarter, eighth: the off-beat eighth and the last one meet no beat line between them.
    const data = buildTablatureRenderData([
      { timeSignature: [2, 4], beats: [{ duration: 0.5, notes: note }, { duration: 0.25, notes: note }, { duration: 0.25, notes: note }, { duration: 1, notes: note }] },
    ]);

    expect(data.renderBeats.map((b) => b.beamRight)).toEqual([true, true, false, false]);
    expect(data.renderBeats.map((b) => b.beamRight2)).toEqual([false, true, false, false]);
  });

  it("restarts the grouping in every bar", () => {
    // A pickup-length first bar must not shift where the next bar's beats fall.
    const data = buildTablatureRenderData([
      { timeSignature: [1, 4], beats: run(0.5, 2) },
      { timeSignature: [2, 4], beats: run(0.5, 4) },
    ]);

    expect(data.renderBeats.map((b) => b.beamRight)).toEqual([true, false, true, false, true, false]);
  });
});

describe("beamGroupLength", () => {
  it("is a beat in simple time and a dotted quarter in compound time", () => {
    expect(beamGroupLength([4, 4])).toBe(1);
    expect(beamGroupLength([2, 2])).toBe(2);
    expect(beamGroupLength([3, 8])).toBe(1);
    expect(beamGroupLength([6, 8])).toBe(1.5);
    expect(beamGroupLength([12, 8])).toBe(1.5);
    expect(beamGroupLength([7, 8])).toBe(1);
  });
});
