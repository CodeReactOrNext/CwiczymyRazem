// @vitest-environment jsdom
import type { BackingTracksApi } from "types/backingTracks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureSongPackRecording } from "./songPackBridge";

// A one-bar tab whose recording was imported with it.
const tabFile = () =>
  new File(
    [
      JSON.stringify({
        format: 1,
        title: "Song",
        artist: "Band",
        lengthSec: 4,
        audioTrackId: "bt_1",
        parts: [
          {
            name: "Lead",
            kind: "guitar",
            stringCount: 6,
            tuning: [0, 0, 0, 0, 0, 0],
            capo: 0,
            beats: [0, 0.5, 1, 1.5, 2].map((time, i) => ({ time: time + 1, bar: i % 4 === 0 })),
            sections: [],
            notes: [{ time: 1, string: 0, fret: 3, sustain: 0 }],
          },
        ],
      }),
    ],
    "Band - Song.rqpack",
  );

let getAssignment: ReturnType<typeof vi.fn>;
let saveAssignment: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getAssignment = vi.fn(async () => null);
  saveAssignment = vi.fn(async (_key: string, patch: object) => patch);
  window.backingTracks = {
    isAvailable: true,
    getAssignment,
    saveAssignment,
    listTracks: vi.fn(async () => [{ id: "bt_1" }]),
  } as unknown as BackingTracksApi;
});

afterEach(() => {
  delete window.backingTracks;
});

describe("ensureSongPackRecording", () => {
  it("puts the recording under the tab, lined up, the first time", async () => {
    expect(await ensureSongPackRecording(tabFile(), "tab_gp_1")).toBe(true);

    expect(saveAssignment).toHaveBeenCalledTimes(1);
    const [key, patch] = saveAssignment.mock.calls[0];
    expect(key).toBe("tab_gp_1");
    expect(patch).toMatchObject({ stems: [{ trackId: "bt_1" }], offsetMs: 1000 });
  });

  it("keeps a recording the player has lined up since", async () => {
    getAssignment.mockResolvedValueOnce({ stems: [{ trackId: "bt_1" }], offsetMs: 1234 });

    expect(await ensureSongPackRecording(tabFile(), "tab_gp_1")).toBe(true);
    expect(saveAssignment).not.toHaveBeenCalled();
  });

  it("does nothing on the web", async () => {
    delete window.backingTracks;
    expect(await ensureSongPackRecording(tabFile(), "tab_gp_1")).toBe(false);
  });
});
