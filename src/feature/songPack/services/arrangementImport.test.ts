// @vitest-environment jsdom
import type { BackingTracksApi } from "types/backingTracks";
import type { GpLibraryApi } from "types/gpLibrary";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ArrangementImportError, importArrangement, isArrangementAudio } from "./arrangementImport";

// A hand-written chart for a made-up song: two bars at 120 BPM.
const chart = (arrangement: string) => `<song version="7">
  <title>Test Song</title><artistName>Test Band</artistName><arrangement>${arrangement}</arrangement>
  <tuning string0="0" string1="0" string2="0" string3="0" string4="0" string5="0" />
  <ebeats>
    <ebeat time="0.0" measure="1" /><ebeat time="0.5" measure="-1" /><ebeat time="1.0" measure="-1" /><ebeat time="1.5" measure="-1" />
    <ebeat time="2.0" measure="2" />
  </ebeats>
  <levels><level difficulty="0"><notes><note time="0.0" string="0" fret="3" sustain="0" /></notes></level></levels>
</song>`;

const fileOf = (name: string, content: string | Uint8Array<ArrayBuffer>) => new File([content], name);

let saveFile: ReturnType<typeof vi.fn>;
let importPaths: ReturnType<typeof vi.fn>;
let deleteTrack: ReturnType<typeof vi.fn>;
let pathForFile: ReturnType<typeof vi.fn>;

const storedTab = async () => {
  const [name, data] = saveFile.mock.calls[0] as [string, ArrayBuffer];
  return { name, tab: JSON.parse(new TextDecoder().decode(data)) };
};

beforeEach(() => {
  saveFile = vi.fn(async (name: string) => ({ id: "gp_1", name }));
  importPaths = vi.fn(async (paths: string[]) => paths.map((path) => ({ ok: true, track: { id: `bt_${path}` } })));
  deleteTrack = vi.fn(async () => undefined);
  pathForFile = vi.fn((file: File) => `/songs/${file.name}`);
  window.gpLibrary = { isAvailable: true, saveFile } as unknown as GpLibraryApi;
  window.backingTracks = { isAvailable: true, importPaths, deleteTrack, pathForFile } as unknown as BackingTracksApi;
});

afterEach(() => {
  delete window.gpLibrary;
  delete window.backingTracks;
});

describe("isArrangementAudio", () => {
  it("knows the formats the backing-track library plays", () => {
    expect(isArrangementAudio("song.OGG")).toBe(true);
    expect(isArrangementAudio("song.mp3")).toBe(true);
    expect(isArrangementAudio("cover.png")).toBe(false);
  });
});

describe("importArrangement", () => {
  it("stores the parts as one tab with the song's recording under it", async () => {
    const result = await importArrangement([
      fileOf("song_bass.xml", chart("Bass")),
      fileOf("song_lead.xml", chart("Lead")),
      fileOf("preview.ogg", new Uint8Array(10)),
      fileOf("song.ogg", new Uint8Array(100)),
      fileOf("cover.png", new Uint8Array(5)),
    ]);

    // The full song, not the short preview next to it.
    expect(importPaths).toHaveBeenCalledWith(["/songs/song.ogg"]);
    const { name, tab } = await storedTab();
    expect(name).toBe("Test Band - Test Song.rqpack");
    expect(tab.parts.map((part: { name: string }) => part.name)).toEqual(["Lead", "Bass"]);
    expect(tab.audioTrackId).toBe("bt_/songs/song.ogg");
    expect(result).toEqual({ file: { id: "gp_1", name: "Test Band - Test Song.rqpack" }, audioMissing: false });
  });

  it("imports the tab alone when no recording came with it", async () => {
    const result = await importArrangement([fileOf("song_lead.xml", chart("Lead"))]);

    expect(importPaths).not.toHaveBeenCalled();
    expect((await storedTab()).tab.audioTrackId).toBeNull();
    expect(result.audioMissing).toBe(true);
  });

  it("keeps the tab when the recording is refused", async () => {
    importPaths.mockResolvedValueOnce([{ ok: false, fileName: "song.ogg", message: "too big" }]);
    const result = await importArrangement([fileOf("song_lead.xml", chart("Lead")), fileOf("song.ogg", "x")]);

    expect(result.audioMissing).toBe(true);
    expect((await storedTab()).tab.audioTrackId).toBeNull();
  });

  it("removes the recording again when the tab can't be saved", async () => {
    saveFile.mockRejectedValueOnce(new Error("disk full"));

    await expect(importArrangement([fileOf("song_lead.xml", chart("Lead")), fileOf("song.ogg", "x")])).rejects.toThrow("disk full");
    expect(deleteTrack).toHaveBeenCalledWith("bt_/songs/song.ogg");
  });

  it("says why when nothing in the files is a part", async () => {
    const error = await importArrangement([fileOf("song_vocals.xml", "<vocals />"), fileOf("song.ogg", "x")]).catch((e) => e);

    expect(error).toBeInstanceOf(ArrangementImportError);
    expect(error.reason).toBe("no_arrangement");
    expect(importPaths).not.toHaveBeenCalled();
  });

  it("only runs in the desktop app", async () => {
    delete window.gpLibrary;
    const error = await importArrangement([fileOf("song_lead.xml", chart("Lead"))]).catch((e) => e);

    expect(error.reason).toBe("desktop_only");
  });
});
