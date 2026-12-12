import { describe, expect, it } from "vitest";

import { buildScaleBox, SCALE_HUNT_BOXES, SCALE_HUNT_SCALES, scaleBoxFrets } from "./scaleBox";

/** "5A,8C | 5D,7E | …", low E string first — the way a box chart reads. */
const chart = (notes: ReturnType<typeof buildScaleBox>) =>
  [6, 5, 4, 3, 2, 1]
    .map((string) =>
      notes
        .filter((note) => note.string === string)
        .map((note) => `${note.fret}${note.name}`)
        .join(","),
    )
    .join(" | ");

describe("buildScaleBox", () => {
  it("draws the five A minor pentatonic boxes as they are taught", () => {
    expect(chart(buildScaleBox("minor_pentatonic", "A", 1))).toBe("5A,8C | 5D,7E | 5G,7A | 5C,7D | 5E,8G | 5A,8C");
    expect(chart(buildScaleBox("minor_pentatonic", "A", 2))).toBe("8C,10D | 7E,10G | 7A,10C | 7D,9E | 8G,10A | 8C,10D");
    expect(chart(buildScaleBox("minor_pentatonic", "A", 3))).toBe("10D,12E | 10G,12A | 10C,12D | 9E,12G | 10A,13C | 10D,12E");
    expect(chart(buildScaleBox("minor_pentatonic", "A", 4))).toBe("12E,15G | 12A,15C | 12D,14E | 12G,14A | 13C,15D | 12E,15G");
    expect(chart(buildScaleBox("minor_pentatonic", "A", 5))).toBe("3G,5A | 3C,5D | 2E,5G | 2A,5C | 3D,5E | 3G,5A");
  });

  it("starts the major pentatonic's Box 1 on its own root", () => {
    expect(chart(buildScaleBox("major_pentatonic", "C", 1))).toBe("8C,10D | 7E,10G | 7A,10C | 7D,9E | 8G,10A | 8C,10D");
  });

  it("marks the roots", () => {
    const roots = buildScaleBox("minor_pentatonic", "A", 1).filter((note) => note.isRoot);
    expect(roots.map((note) => note.key)).toEqual(["6-5", "4-7", "1-5"]);
  });

  it("orders the notes by pitch, one spot per pitch", () => {
    for (const scale of SCALE_HUNT_SCALES) {
      for (const box of SCALE_HUNT_BOXES) {
        const notes = buildScaleBox(scale, "F#", box);
        expect(notes).toHaveLength(12);
        expect(notes.map((note) => note.pitchIndex)).toEqual([...Array(12).keys()]);
        notes.slice(1).forEach((note, i) => expect(note.midi).toBeGreaterThan(notes[i].midi));
      }
    }
  });

  it("never needs an open string", () => {
    for (const scale of SCALE_HUNT_SCALES) {
      for (const root of ["C", "D", "E", "F", "G", "A", "B"]) {
        for (const box of SCALE_HUNT_BOXES) {
          const { startFret, endFret } = scaleBoxFrets(buildScaleBox(scale, root, box));
          expect(startFret).toBeGreaterThanOrEqual(2);
          expect(endFret).toBeLessThanOrEqual(18);
        }
      }
    }
  });

  it("gives nothing for a note it doesn't know", () => {
    expect(buildScaleBox("minor_pentatonic", "H", 1)).toEqual([]);
  });
});

describe("scaleBoxFrets", () => {
  it("spans the box", () => {
    expect(scaleBoxFrets(buildScaleBox("minor_pentatonic", "A", 1))).toEqual({ startFret: 5, endFret: 8 });
  });
});
