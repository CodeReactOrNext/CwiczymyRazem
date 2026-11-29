import { getBackingTrackApi } from "feature/backingTrack/services/backingTrackBridge";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readTabsWithRecording } from "./tabSyncStore";

vi.mock("feature/backingTrack/services/backingTrackBridge", () => ({
  getBackingTrackApi: vi.fn(),
}));
vi.mock("feature/songPack/services/songPackBridge", () => ({
  ensureSongPackRecording: vi.fn(),
}));
vi.mock("feature/songs/services/tabFile.service", () => ({ parseTabFile: vi.fn() }));
vi.mock("feature/songs/services/userGpFiles.service", () => ({
  fetchGpFileAsFile: vi.fn(),
  getUserGpFiles: vi.fn(),
}));
vi.mock("feature/songs/services/userSongProgress.service", () => ({
  getAllUserSongProgress: vi.fn(),
}));

const mockApi = (getAssignment: (key: string) => Promise<unknown>) =>
  vi.mocked(getBackingTrackApi).mockReturnValue({ getAssignment } as never);

describe("readTabsWithRecording", () => {
  beforeEach(() => vi.mocked(getBackingTrackApi).mockReset());

  it("returns nothing outside the desktop app", async () => {
    vi.mocked(getBackingTrackApi).mockReturnValue(null);
    expect(await readTabsWithRecording(["a"])).toEqual([]);
  });

  it("keeps only the tabs whose entry holds a recording", async () => {
    mockApi(async (key) => {
      if (key === "tab_a") return { stems: [{ trackId: "t1" }] };
      if (key === "tab_b") return { stems: [] };
      return null;
    });
    expect(await readTabsWithRecording(["a", "b", "c"])).toEqual(["a"]);
  });

  it("treats a failed read as no recording", async () => {
    mockApi(async (key) => {
      if (key === "tab_a") throw new Error("store unavailable");
      return { stems: [{ trackId: "t1" }] };
    });
    expect(await readTabsWithRecording(["a", "b"])).toEqual(["b"]);
  });
});
