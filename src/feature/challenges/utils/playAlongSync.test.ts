import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import { describe, expect, it } from "vitest";

import {
  cleanTempoAnchors,
  EARLIEST_START_MS,
  nudgePlayAlongStart,
  playAlongSyncFrom,
  shiftTempoAnchors,
  startShiftFromTaps,
} from "./playAlongSync";

describe("playAlongSyncFrom", () => {
  it("measures the pass along the recording's own tempo", () => {
    // Tab at 120 (a beat every 0.5 s), beat 0 at 2 s; the band reaches beat 16 at 11 s — slower.
    expect(
      playAlongSyncFrom({ offsetMs: 2000, sourceBpm: 120, tempoAnchors: [{ beat: 16, sec: 11 }] }, 16),
    ).toEqual({ offsetMs: 2000, bpm: 120, tempoAnchors: [{ beat: 16, sec: 11 }], durationSec: 9 });
  });

  it("counts the bars before the recording starts too", () => {
    const sync = playAlongSyncFrom({ offsetMs: -4000, sourceBpm: 120, tempoAnchors: [{ beat: 16, sec: 4 }] }, 16);
    expect(sync.durationSec).toBe(8);
  });
});

describe("cleanTempoAnchors", () => {
  it("keeps only real beats at real times", () => {
    expect(cleanTempoAnchors([{ beat: "4", sec: 2 }])).toEqual([{ beat: 4, sec: 2 }]);
    expect(cleanTempoAnchors([{ beat: 4, sec: Number.NaN }])).toBeNull();
    expect(cleanTempoAnchors([{ beat: -1, sec: 2 }])).toBeNull();
    expect(cleanTempoAnchors("nope")).toBeNull();
  });

  it("takes a pin before the recording starts, within the tool's own bound", () => {
    expect(cleanTempoAnchors([{ beat: 4, sec: -2 }])).toEqual([{ beat: 4, sec: -2 }]);
    expect(cleanTempoAnchors([{ beat: 4, sec: -31 }])).toBeNull();
  });
});

describe("shiftTempoAnchors", () => {
  it("moves every anchor with the start", () => {
    expect(shiftTempoAnchors([{ beat: 4, sec: 2 }, { beat: 8, sec: 4 }], 10)).toEqual([
      { beat: 4, sec: 2.01 },
      { beat: 8, sec: 4.01 },
    ]);
  });
});

describe("nudgePlayAlongStart", () => {
  it("moves the start and the sync's pins together", () => {
    const moved = nudgePlayAlongStart({ offsetMs: 1000, tempoAnchors: [{ beat: 4, sec: 3 }], bpm: 120 }, -20);
    expect(moved).toEqual({ offsetMs: 980, tempoAnchors: [{ beat: 4, sec: 2.98 }], bpm: 120 });
  });

  it("moves a start without a sync on its own", () => {
    expect(nudgePlayAlongStart({ offsetMs: 500 }, 30)).toEqual({ offsetMs: 530 });
  });

  it("stops at the earliest start and moves the pins only as far as the start went", () => {
    const moved = nudgePlayAlongStart(
      { offsetMs: EARLIEST_START_MS + 40, tempoAnchors: [{ beat: 4, sec: 2 }] },
      -100,
    );
    expect(moved.offsetMs).toBe(EARLIEST_START_MS);
    expect(moved.tempoAnchors).toEqual([{ beat: 4, sec: 1.96 }]);
  });
});

describe("startShiftFromTaps", () => {
  it("finds how much later the video starts than the recording", () => {
    const map = createRecordingTempoMap({ anchors: [{ beat: 8, sec: 5 }], offsetMs: 1000, sourceBpm: 120 });
    // Beats 0–2 of the sync are at 1, 1.5 and 2 s; the taps come 3 s later, give or take.
    expect(startShiftFromTaps([4.02, 4.48, 5], map.secForBeat)).toBe(3000);
  });

  it("says nothing without taps", () => {
    expect(startShiftFromTaps([], (beat) => beat)).toBeNull();
  });
});
