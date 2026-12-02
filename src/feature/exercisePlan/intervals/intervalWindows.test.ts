import { NOTES } from "utils/audio/noteUtils";
import { describe, expect, it } from "vitest";

import { INTERVALS, noteAtInterval } from "./intervalDefinitions";
import { cellMidi, shapeTargets } from "./intervalShapes";
import { intervalWindows, pickGivenRoot, pickIntervalWindow, WHOLE_NECK_WINDOW, windowFitsInterval } from "./intervalWindows";

/** The 4th and the two 7ths have one shape from a root off the G–B pair; the rest two. */
const SINGLE_SHAPE = new Set(["P4", "m7", "M7"]);

describe("interval windows", () => {
  it("finds a narrow window for every root and interval on the full neck", () => {
    for (const root of NOTES) {
      for (const interval of INTERVALS) {
        const target = noteAtInterval(root, interval.semitones);
        expect(intervalWindows(root, target, 4).length, `${root} ${interval.name}`).toBeGreaterThan(1);
      }
    }
  });

  it("only hands out windows that hold a real shape of the interval", () => {
    for (let i = 0; i < 200; i++) {
      const root = NOTES[i % 12];
      const target = noteAtInterval(root, INTERVALS[i % INTERVALS.length].semitones);
      const window = pickIntervalWindow(root, target, 4, [3, 2]);
      if (window === WHOLE_NECK_WINDOW) continue;
      expect(window.endFret - window.startFret).toBe(3);
      expect(window.endFret).toBeLessThanOrEqual(12);
      expect(windowFitsInterval(window, root, target, [3, 2])).toBe(true);
    }
  });

  it("fits the minor 3rd from the report into frets 0–3 through the D string", () => {
    // F → G#: from the F on the low E the shape runs off the window, from the F on
    // the D string it doesn't (one string higher, two frets back).
    expect(windowFitsInterval({ startFret: 0, endFret: 3 }, "F", "G#")).toBe(true);
    // With only the low E and the G string in play the sole pair is a 10th apart.
    expect(windowFitsInterval({ startFret: 0, endFret: 3 }, "F", "G#", [6, 3])).toBe(false);
  });

  it("moves to a different window from one round to the next", () => {
    let previous = pickIntervalWindow("C", "G", 4);
    for (let i = 0; i < 50; i++) {
      const next = pickIntervalWindow("C", "G", 4, undefined, previous);
      expect(next.startFret).not.toBe(previous.startFret);
      previous = next;
    }
  });

  it("falls back to the whole neck when nothing narrow fits", () => {
    expect(pickIntervalWindow("C", "C#", 1, [6])).toEqual(WHOLE_NECK_WINDOW);
  });
});

describe("pickGivenRoot", () => {
  it("places a root that offers every shape of the interval, all inside a six-fret window", () => {
    for (const root of ["C", "D", "E", "F", "G", "A", "B"]) {
      for (const interval of INTERVALS) {
        const target = noteAtInterval(root, interval.semitones);
        for (let i = 0; i < 10; i++) {
          const given = pickGivenRoot(root, target, 6);
          const label = `${root} ${interval.name}`;
          expect(given, label).not.toBeNull();
          const { anchor, window } = given!;
          expect(window.endFret - window.startFret, label).toBe(5);
          expect(window.startFret, label).toBeGreaterThanOrEqual(0);
          expect(window.endFret, label).toBeLessThanOrEqual(12);
          expect(cellMidi(anchor) % 12, label).toBe(NOTES.indexOf(root));
          expect(anchor.fret, label).toBeGreaterThanOrEqual(window.startFret);
          expect(anchor.fret, label).toBeLessThanOrEqual(window.endFret);
          // Every shape the root has on the neck is on the board.
          const everywhere = shapeTargets(anchor, interval.semitones, WHOLE_NECK_WINDOW);
          expect(shapeTargets(anchor, interval.semitones, window), label).toEqual(everywhere);
          expect(everywhere.length, label).toBeGreaterThanOrEqual(SINGLE_SHAPE.has(interval.id) ? 1 : 2);
        }
      }
    }
  });

  it("moves the root from one round to the next", () => {
    let previous = pickGivenRoot("A", "C", 6)!.anchor;
    for (let i = 0; i < 40; i++) {
      const next = pickGivenRoot("A", "C", 6, undefined, previous)!.anchor;
      expect(next).not.toEqual(previous);
      previous = next;
    }
  });

  it("has nothing to place for an interval that isn't one", () => {
    expect(pickGivenRoot("A", "A", 6)).toBeNull();
    expect(pickGivenRoot("H", "C", 6)).toBeNull();
  });
});
