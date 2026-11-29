import { describe, expect, it } from "vitest";

import { readDroppedFiles } from "./droppedFiles";

const file = (name: string) => new File(["x"], name);

/** A file entry as the browser hands it out from a drop. */
const fileEntry = (name: string) => ({
  isFile: true,
  isDirectory: false,
  file: (resolve: (f: File) => void) => resolve(file(name)),
});

/** A folder entry whose reader hands its children out in batches of two. */
const folderEntry = (children: unknown[]) => ({
  isFile: false,
  isDirectory: true,
  createReader: () => {
    let at = 0;
    return {
      readEntries: (resolve: (batch: unknown[]) => void) => {
        resolve(children.slice(at, at + 2));
        at += 2;
      },
    };
  },
});

const drop = (entries: unknown[], files: File[] = []) =>
  ({
    items: entries.map((entry) => ({ kind: "file", webkitGetAsEntry: () => entry })),
    files,
  }) as unknown as DataTransfer;

describe("readDroppedFiles", () => {
  it("passes loose files through as dropped", async () => {
    const loose = [file("a.gp5"), file("b.gpx")];
    const result = await readDroppedFiles(drop([fileEntry("a.gp5"), fileEntry("b.gpx")], loose));
    expect(result).toEqual(loose);
  });

  it("opens folders, subfolders and every batch of a folder", async () => {
    const song = folderEntry([
      fileEntry("song_lead.xml"),
      fileEntry("song_bass.xml"),
      fileEntry("song.ogg"),
      folderEntry([fileEntry("preview.ogg")]),
    ]);
    const result = await readDroppedFiles(drop([song, fileEntry("notes.txt")]));
    expect(result.map((f) => f.name).sort()).toEqual(["notes.txt", "preview.ogg", "song.ogg", "song_bass.xml", "song_lead.xml"]);
  });
});
