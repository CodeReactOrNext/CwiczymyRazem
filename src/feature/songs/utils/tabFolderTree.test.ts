import { describe, expect, it } from "vitest";

import {
  childFolders,
  dirTrail,
  filesInDir,
  folderTrailNames,
  matchesTabQuery,
} from "./tabFolderTree";

const tab = (name: string, dir: string, folderId = "tfl_a") => ({ name, tabFolder: { folderId, dir } });

const files = [
  tab("Cliffs of Dover.gp5", ""),
  tab("Satch Boogie.gpx", "Joe Satriani"),
  tab("Summer Song.gp", "Joe Satriani"),
  tab("Blues lick 10.gp", "Licks/Blues"),
  tab("Blues lick 2.gp", "Licks/Blues"),
  tab("Legato.gp", "Licks"),
  tab("Other.gp5", "", "tfl_b"),
  { name: "Uploaded.gp5" },
];

describe("childFolders", () => {
  it("lists the folders right under the top of a linked folder, counting every tab below", () => {
    expect(childFolders(files, "tfl_a", "")).toEqual([
      { name: "Joe Satriani", dir: "Joe Satriani", tabCount: 2 },
      { name: "Licks", dir: "Licks", tabCount: 3 },
    ]);
  });

  it("goes one level at a time", () => {
    expect(childFolders(files, "tfl_a", "Licks")).toEqual([{ name: "Blues", dir: "Licks/Blues", tabCount: 2 }]);
    expect(childFolders(files, "tfl_a", "Licks/Blues")).toEqual([]);
  });

  it("does not take a folder whose name only starts the same", () => {
    expect(childFolders([...files, tab("x.gp", "Licks and more")], "tfl_a", "Licks")).toEqual([
      { name: "Blues", dir: "Licks/Blues", tabCount: 2 },
    ]);
  });
});

describe("filesInDir", () => {
  it("keeps only the tabs right in the folder, numbers in order", () => {
    expect(filesInDir(files, "tfl_a", "Licks/Blues").map((file) => file.name)).toEqual([
      "Blues lick 2.gp",
      "Blues lick 10.gp",
    ]);
    expect(filesInDir(files, "tfl_a", "").map((file) => file.name)).toEqual(["Cliffs of Dover.gp5"]);
  });
});

describe("dirTrail", () => {
  it("steps down to a folder", () => {
    expect(dirTrail("Licks/Blues")).toEqual([
      { name: "Licks", dir: "Licks" },
      { name: "Blues", dir: "Licks/Blues" },
    ]);
    expect(dirTrail("")).toEqual([]);
  });
});

describe("folderTrailNames", () => {
  it("names a cloud folder and its parents, outermost first", () => {
    const folders = [
      { id: "a", name: "Songs", parentId: null },
      { id: "b", name: "Metal", parentId: "a" },
    ];
    expect(folderTrailNames("b", folders)).toEqual(["Songs", "Metal"]);
    expect(folderTrailNames(null, folders)).toEqual([]);
  });
});

describe("matchesTabQuery", () => {
  it("wants every word somewhere, in any order and case", () => {
    expect(matchesTabQuery("Joe Satriani - Satch Boogie.gpx Transcriptions Joe Satriani", "boogie SAT")).toBe(true);
    expect(matchesTabQuery("Joe Satriani - Satch Boogie.gpx", "boogie vai")).toBe(false);
  });

  it("ignores accents", () => {
    expect(matchesTabQuery("Beyoncé - Halo.gp", "beyonce")).toBe(true);
  });

  it("matches nothing for an empty query", () => {
    expect(matchesTabQuery("anything", "   ")).toBe(false);
  });
});
