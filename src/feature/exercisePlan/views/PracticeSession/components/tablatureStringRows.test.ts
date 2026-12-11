import { describe, expect, it } from "vitest";

import { staffLineSpacing, staffLineWidth, stringRow, tuningGutterStrings } from "./tablatureStringRows";

describe("stringRow", () => {
  it("puts the high e on the top line by default", () => {
    expect(stringRow(1)).toBe(0);
    expect(stringRow(6)).toBe(5);
  });

  it("turns the staff upside down when strings are flipped", () => {
    expect(stringRow(1, true)).toBe(5);
    expect(stringRow(6, true)).toBe(0);
  });

  it("uses every line exactly once either way", () => {
    const strings = [1, 2, 3, 4, 5, 6];
    for (const flipped of [false, true]) {
      const rows = strings.map((string) => stringRow(string, flipped));
      expect([...rows].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    }
  });
});

describe("a four-string staff", () => {
  it("puts the G on top and the E on the bottom line", () => {
    expect(stringRow(1, false, 4)).toBe(0);
    expect(stringRow(4, false, 4)).toBe(3);
    expect(stringRow(4, true, 4)).toBe(0);
  });

  it("spreads its lines over the height six strings take", () => {
    expect(staffLineSpacing(32, 4) * 3).toBe(32 * 5);
    expect(staffLineSpacing(32)).toBe(32);
  });
});

describe("staffLineWidth", () => {
  it("draws a guitar's three plain strings thin and its wound ones heavier towards the low E", () => {
    const widths = [0, 1, 2, 3, 4, 5].map((row) => staffLineWidth(row));
    expect(widths.slice(0, 3)).toEqual([1, 1, 1]);
    expect(widths[3]).toBeGreaterThan(1);
    expect(widths[4]).toBeGreaterThan(widths[3]);
    expect(widths[5]).toBeGreaterThan(widths[4]);
  });

  it("follows the strings when the staff is flipped", () => {
    expect(staffLineWidth(0, true)).toBe(staffLineWidth(5));
    expect(staffLineWidth(5, true)).toBe(1);
  });

  it("treats every string of a bass as wound", () => {
    expect([0, 1, 2, 3].every((row) => staffLineWidth(row, false, 4) > 1)).toBe(true);
  });
});

describe("tuningGutterStrings", () => {
  const palette = ["#1", "#2", "#3", "#4", "#5", "#6", "#7"];
  const labels = (notation: string, count = 6) => tuningGutterStrings(notation, count, palette).map((s) => s.label);

  it("writes the high e in lower case when the low string shares its name", () => {
    expect(labels("E A D G B E")).toEqual(["e", "B", "G", "D", "A", "E"]);
    expect(labels("Eb Ab Db Gb Bb Eb")).toEqual(["eb", "Bb", "Gb", "Db", "Ab", "Eb"]);
    expect(labels("B E A D G B E", 7)).toEqual(["e", "B", "G", "D", "A", "E", "B"]);
  });

  it("leaves a top string with a name of its own as it is", () => {
    expect(labels("D A D G B E")).toEqual(["E", "B", "G", "D", "A", "D"]);
    expect(labels("E A D G", 4)).toEqual(["G", "D", "A", "E"]);
  });

  it("gives a string the notation doesn't name an empty pill", () => {
    expect(labels("E A D G B E", 7)).toEqual(["e", "B", "G", "D", "A", "E", ""]);
  });
});
