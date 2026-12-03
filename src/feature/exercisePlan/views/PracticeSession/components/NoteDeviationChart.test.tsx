// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { RunNote } from "../utils/timingGrade";
import { chartValues, gradeStops, NoteDeviationChart, SCALES, SMOOTH_FROM, smoothedValues, smoothWindow } from "./NoteDeviationChart";

afterEach(cleanup);

const notes: RunNote[] = [
  { hit: true, timingMs: -40, cents: 12 },
  { hit: false, timingMs: null, cents: null },
  { hit: true, timingMs: 130, cents: null },
  { hit: true, timingMs: null, cents: -35 },
];

describe("chartValues", () => {
  it("takes only the notes that were measured on what the chart shows", () => {
    expect(chartValues(notes, "intonation")).toEqual([12, -35]);
    expect(chartValues(notes, "timing")).toEqual([-40, 130]);
  });
});

describe("smoothedValues", () => {
  it("takes each note's neighbourhood median, so one stray note doesn't spike the line", () => {
    const values = [10, 12, 400, 11, 9, 10, 13];
    const line = smoothedValues(values, 5);
    expect(line.map((point) => point.m)).toEqual([12, 11.5, 11, 11, 11, 10.5, 10]);
    expect(line[3].band).toEqual([10, 12]);
    expect(line[0].n).toBe(1);
  });

  it("widens the window with the run", () => {
    expect(smoothWindow(40)).toBe(5);
    expect(smoothWindow(600)).toBe(17);
  });
});

describe("gradeStops", () => {
  const scale = SCALES.timing;

  it("steps the colour where the line crosses a grade's edge", () => {
    const stops = gradeStops(-50, 150, scale);
    expect(stops.map((stop) => stop.offset)).toEqual([0, 0.25, 0.25, 1]);
    expect(stops.map((stop) => stop.color)).toEqual(["#f59e0b", "#f59e0b", "#10b981", "#10b981"]);
  });

  it("is one colour for a line inside one grade", () => {
    expect(new Set(gradeStops(-40, 60, scale).map((stop) => stop.color))).toEqual(new Set(["#10b981"]));
  });
});

describe("NoteDeviationChart", () => {
  it("draws a long run as its course, not note by note", () => {
    const long: RunNote[] = Array.from({ length: SMOOTH_FROM + 1 }, (_, i) => ({ hit: true, timingMs: (i % 7) * 20 - 60, cents: null }));
    render(<NoteDeviationChart variant='timing' notes={long} />);
    expect(screen.getByText("Timing across the run")).toBeTruthy();
    expect(screen.getByText(`${SMOOTH_FROM + 1} notes`)).toBeTruthy();
    expect(screen.queryByText("Timing, note by note")).toBeNull();
  });

  it("labels an intonation run with its direction and note count", () => {
    render(<NoteDeviationChart variant='intonation' notes={notes} />);
    expect(screen.getByText("Intonation, note by note")).toBeTruthy();
    expect(screen.getByText("2 notes")).toBeTruthy();
    expect(screen.getByText("sharp")).toBeTruthy();
    expect(screen.getByText("flat")).toBeTruthy();
  });

  it("labels a timing run with early and late", () => {
    render(<NoteDeviationChart variant='timing' notes={notes} />);
    expect(screen.getByText("Timing, note by note")).toBeTruthy();
    expect(screen.getByText("late")).toBeTruthy();
    expect(screen.getByText("early")).toBeTruthy();
  });
});
