import { describe, expect, it } from "vitest";

import {
  resolveTabEditorTuning,
  tabEditorTuningFromFile,
  tabEditorTunings,
} from "./tabEditorTuning";

// Open strings, string 1 (highest) first, as Guitar Pro lists them.
const STANDARD_GUITAR = [64, 59, 55, 50, 45, 40];
const DROP_D_GUITAR = [64, 59, 55, 50, 45, 38];

describe("tabEditorTunings", () => {
  it("offers six-string guitar presets only", () => {
    const tunings = tabEditorTunings("guitar");
    expect(tunings.map((t) => t.id)).toContain("drop-d");
    expect(tunings.every((t) => t.stringCount === 6 && t.instrument === "guitar")).toBe(true);
  });

  it("offers four-string bass presets only", () => {
    const tunings = tabEditorTunings("bass");
    expect(tunings.map((t) => t.id)).toContain("bass-drop-d");
    expect(tunings.every((t) => t.stringCount === 4 && t.instrument === "bass")).toBe(true);
  });
});

describe("resolveTabEditorTuning", () => {
  it("keeps a preset the editor offers", () => {
    expect(resolveTabEditorTuning("guitar", "drop-c").id).toBe("drop-c");
  });

  it("falls back to the instrument's standard", () => {
    expect(resolveTabEditorTuning("guitar", undefined).id).toBe("standard");
    expect(resolveTabEditorTuning("guitar", "seven-drop-a").id).toBe("standard");
    expect(resolveTabEditorTuning("bass", "drop-d").id).toBe("bass-standard");
  });
});

describe("tabEditorTuningFromFile", () => {
  it("reads the file's tuning", () => {
    expect(tabEditorTuningFromFile(DROP_D_GUITAR, "guitar").id).toBe("drop-d");
    expect(tabEditorTuningFromFile(STANDARD_GUITAR, "guitar").id).toBe("standard");
  });

  it("falls back to standard when the file doesn't say or no preset fits", () => {
    expect(tabEditorTuningFromFile(undefined, "guitar").id).toBe("standard");
    expect(tabEditorTuningFromFile([64, 59, 55, 50, 45, 41], "guitar").id).toBe("standard");
  });
});
