import { afterEach, describe, expect, it } from "vitest";

import { newestDue, ringSlotsFor } from "./frameRing";
import { clearFretboardFeed, fretboardSnapshotAt, pushFretboardSnapshot } from "./fretboardFeed";

afterEach(() => clearFretboardFeed());

describe("fretboardSnapshotAt", () => {
  it("is what the session showed at the time: the last snapshot by then", () => {
    for (let at = 1000; at <= 1100; at += 16) pushFretboardSnapshot({ atMs: at, marks: [] });
    expect(fretboardSnapshotAt(1040)?.atMs).toBe(1032);
    expect(fretboardSnapshotAt(1032)?.atMs).toBe(1032);
    expect(fretboardSnapshotAt(5000)?.atMs).toBe(1096);
  });

  it("is nothing before the first snapshot", () => {
    pushFretboardSnapshot({ atMs: 1000, marks: [] });
    expect(fretboardSnapshotAt(999)).toBeNull();
  });

  it("forgets what is older than any take needs", () => {
    pushFretboardSnapshot({ atMs: 0, marks: [] });
    pushFretboardSnapshot({ atMs: 10_000, marks: [] });
    expect(fretboardSnapshotAt(5000)).toBeNull();
  });

  it("starts over when the clock steps back", () => {
    pushFretboardSnapshot({ atMs: 10_000, marks: [] });
    pushFretboardSnapshot({ atMs: 2000, marks: [] });
    expect(fretboardSnapshotAt(9000)?.atMs).toBe(2000);
  });
});

describe("frame ring", () => {
  it("hands out the newest frame that is due", () => {
    expect(newestDue([100, 116, 133, Number.NaN], 120)).toBe(1);
    expect(newestDue([150, 116, 133], 140)).toBe(2);
    expect(newestDue([100, 116], 50)).toBe(-1);
  });

  it("has room for the hold at the frame rate", () => {
    expect(ringSlotsFor(120, 60)).toBe(Math.ceil(0.24 * 60) + 2);
    expect(ringSlotsFor(5000, 60)).toBe(48);
  });
});
