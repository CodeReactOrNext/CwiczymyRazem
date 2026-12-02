import { describe, expect, it } from "vitest";

import { revealInterval } from "./clickTargets";

describe("revealInterval", () => {
  // A → Perfect 5th ↑ (7 semitones) → E, frets 0–12.
  it("answers from the root the player placed", () => {
    // A on the B string, fret 10: the E above it is one string higher, fret 12.
    expect(revealInterval({ string: 2, fret: 10 }, [{ string: 6, fret: 5 }], 7, 0, 12)).toEqual({
      root: { string: 2, fret: 10 },
      target: { string: 1, fret: 12 },
    });
  });

  it("picks the closest shape when no root was placed", () => {
    // Both roots have a 5th within reach; the power-chord shape off the low E is
    // the tighter one.
    const roots = [{ string: 6, fret: 5 }, { string: 5, fret: 12 }];
    expect(revealInterval(null, roots, 7, 0, 12)).toEqual({ root: roots[0], target: { string: 5, fret: 7 } });
  });

  it("answers above the root, never below it", () => {
    const reveal = revealInterval({ string: 4, fret: 7 }, [], 7, 0, 12);
    expect(reveal?.target).toEqual({ string: 3, fret: 9 });
  });

  it("has nothing to show when no root has the interval above it in the window", () => {
    expect(revealInterval(null, [], 7, 0, 12)).toBeNull();
    // Frets 5–6: both 5ths above the A at 6-5 (frets 7 and 2) are off the board.
    expect(revealInterval(null, [{ string: 6, fret: 5 }], 7, 5, 6)).toBeNull();
  });
});
