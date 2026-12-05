import { describe, expect, it } from "vitest";

import {
  areBarsValid,
  CHORD_PRESETS,
  CHORD_ROOTS,
  CHORD_SUFFIXES,
  clampBpm,
  isPlayableChord,
  presetInKey,
  splitChord,
  transposeChord,
} from "./jamChords";

describe("jam chords", () => {
  it("accepts every chord the picker can make", () => {
    for (const root of CHORD_ROOTS) {
      for (const suffix of CHORD_SUFFIXES) expect(isPlayableChord(`${root}${suffix}`), `${root}${suffix}`).toBe(true);
    }
  });

  it("rejects what the band can't play", () => {
    expect(isPlayableChord("H7")).toBe(false);
    expect(isPlayableChord("C13#11")).toBe(false);
    expect(isPlayableChord("")).toBe(false);
  });

  it("checks bars: one or two chords each, 1–32 of them", () => {
    expect(areBarsValid(["C7", "Dm7 G7"])).toBe(true);
    expect(areBarsValid([])).toBe(false);
    expect(areBarsValid(["C D E"])).toBe(false);
    expect(areBarsValid([""])).toBe(false);
    expect(areBarsValid(Array.from({ length: 33 }, () => "C"))).toBe(false);
  });

  it("transposes keeping the chord type and the bass note", () => {
    expect(transposeChord("C7", 9)).toBe("A7");
    expect(transposeChord("Dm7b5", 2)).toBe("Em7b5");
    expect(transposeChord("C/E", 2)).toBe("D/F#");
    expect(transposeChord("Bb", -2)).toBe("Ab");
  });

  it("moves presets into the chosen key", () => {
    expect(presetInKey("blues", "A").slice(0, 4)).toEqual(["A7", "D7", "A7", "A7"]);
    expect(presetInKey("two_five_one", "F")).toEqual(["Gm7", "C7", "Fmaj7", "Fmaj7"]);
    for (const preset of CHORD_PRESETS) expect(areBarsValid(presetInKey(preset.id, "Eb")), preset.id).toBe(true);
  });

  it("splits a symbol for the picker", () => {
    expect(splitChord("F#m7b5")).toEqual({ root: "F#", suffix: "m7b5" });
    expect(splitChord("Db7")).toEqual({ root: "C#", suffix: "7" });
    expect(splitChord("C/E")).toBeNull();
  });

  it("keeps the tempo in range", () => {
    expect(clampBpm(10)).toBe(40);
    expect(clampBpm(300)).toBe(240);
    expect(clampBpm(92.4)).toBe(92);
  });
});
