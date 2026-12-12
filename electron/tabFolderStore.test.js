import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import * as tabFolderStore from "./tabFolderStore";

// electron's `app` module only exists inside the real Electron runtime, so use
// the test-only directory override (same approach as courseStore.test.js).
const testUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tab-folder-store-test-"));
tabFolderStore._setUserDataDirForTests(testUserDataDir);
const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), "tab-folder-store-source-"));

afterAll(() => {
  fs.rmSync(testUserDataDir, { recursive: true, force: true });
  fs.rmSync(sourceDir, { recursive: true, force: true });
});

let root;
let folderCount = 0;

const abs = (rel) => path.join(root, ...rel.split("/"));
const write = (rel, content) => {
  fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
  fs.writeFileSync(abs(rel), content);
};
const move = (from, to) => {
  fs.mkdirSync(path.dirname(abs(to)), { recursive: true });
  fs.renameSync(abs(from), abs(to));
};

const link = (folder = root) => tabFolderStore.addScanned(tabFolderStore.scanFolder(folder).scanId);
const tabs = () => tabFolderStore.listAll().files;
const idOf = (name) => tabs().find((file) => file.name === name)?.id;

beforeEach(() => {
  fs.rmSync(path.join(testUserDataDir, "tab-folders"), { recursive: true, force: true });
  folderCount += 1;
  root = path.join(sourceDir, `Transcriptions ${folderCount}`);
  write("Eric Johnson - Cliffs of Dover.gp5", "cliffs v1");
  write("Joe Satriani/Joe Satriani - Satch Boogie.gpx", "satch");
  write("Joe Satriani/Joe Satriani - Summer Song.gp", "summer");
  write("Licks/Blues/Blues lick 01.gp", "lick");
  write("Licks/notes.txt", "not a tab");
  write("Joe Satriani/._Joe Satriani - Satch Boogie.gpx", "mac metadata");
  write(".hidden/Secret.gp5", "hidden");
});

describe("tabFolderStore", () => {
  it("starts empty", () => {
    expect(tabFolderStore.listAll()).toEqual({ folders: [], files: [] });
  });

  it("previews a folder without linking it", () => {
    const scan = tabFolderStore.scanFolder(root);
    expect(scan).toMatchObject({
      name: `Transcriptions ${folderCount}`,
      tabCount: 4,
      looseCount: 1,
      folders: [
        { name: "Joe Satriani", tabCount: 2 },
        { name: "Licks", tabCount: 1 },
      ],
      problem: null,
    });
    expect(tabFolderStore.listAll().folders).toEqual([]);
  });

  it("lists the tabs of a linked folder with where they sit, and nothing else", () => {
    const folder = link();
    expect(folder).toMatchObject({ available: true, tabCount: 4, folderCount: 2 });

    const files = tabs();
    expect(files.map((file) => [file.dir, file.name]).sort()).toEqual([
      ["", "Eric Johnson - Cliffs of Dover.gp5"],
      ["Joe Satriani", "Joe Satriani - Satch Boogie.gpx"],
      ["Joe Satriani", "Joe Satriani - Summer Song.gp"],
      ["Licks/Blues", "Blues lick 01.gp"],
    ]);
    expect(files.every((file) => file.folderId === folder.id)).toBe(true);
    expect(files.every((file) => /^gpf_[a-f0-9]{16}$/.test(file.id))).toBe(true);
  });

  it("reads a tab by its id, never by a path", () => {
    link();
    const stored = tabFolderStore.readFile(idOf("Eric Johnson - Cliffs of Dover.gp5"));
    expect(stored.name).toBe("Eric Johnson - Cliffs of Dover.gp5");
    expect(Buffer.from(stored.data).toString()).toBe("cliffs v1");
    expect(tabFolderStore.readFile("../../etc/passwd")).toBeNull();
    expect(tabFolderStore.readFile("gpf_0000000000000000")).toBeNull();
  });

  it("shows a tab added in the folder the next time it is listed", () => {
    link();
    write("John Mayer/Gravity.gp5", "gravity");
    expect(tabs().map((file) => file.name)).toContain("Gravity.gp5");
  });

  it("keeps a tab's id when the file is edited in place", () => {
    link();
    const before = idOf("Eric Johnson - Cliffs of Dover.gp5");
    write("Eric Johnson - Cliffs of Dover.gp5", "cliffs v2, with the solo fixed");
    expect(idOf("Eric Johnson - Cliffs of Dover.gp5")).toBe(before);
    expect(Buffer.from(tabFolderStore.readFile(before).data).toString()).toBe("cliffs v2, with the solo fixed");
  });

  it("keeps a tab's id when it is renamed or moved inside the folder", () => {
    link();
    const before = idOf("Eric Johnson - Cliffs of Dover.gp5");
    move("Eric Johnson - Cliffs of Dover.gp5", "Eric Johnson/Cliffs of Dover.gp5");
    const after = tabs().find((file) => file.id === before);
    expect(after).toMatchObject({ dir: "Eric Johnson", name: "Cliffs of Dover.gp5" });
  });

  it("finds a moved tab when it is opened before the folder is listed again", () => {
    link();
    const id = idOf("Joe Satriani - Summer Song.gp");
    move("Joe Satriani/Joe Satriani - Summer Song.gp", "Summer Song.gp");
    expect(tabFolderStore.findFile(id)).toEqual({ id, name: "Summer Song.gp" });
  });

  it("gives byte-identical copies ids of their own", () => {
    write("Backup/Blues lick 01.gp", "lick");
    link();
    const ids = tabs()
      .filter((file) => file.name === "Blues lick 01.gp")
      .map((file) => file.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("drops a deleted tab from the list", () => {
    link();
    const id = idOf("Joe Satriani - Satch Boogie.gpx");
    fs.rmSync(abs("Joe Satriani/Joe Satriani - Satch Boogie.gpx"));
    expect(tabs().map((file) => file.id)).not.toContain(id);
    expect(tabFolderStore.readFile(id)).toBeNull();
  });

  it("refuses a folder that is on the shelf already, inside one, or holds one", () => {
    link();
    expect(tabFolderStore.scanFolder(root).problem).toBe("already-linked");
    expect(tabFolderStore.scanFolder(abs("Joe Satriani")).problem).toBe("inside-linked");
    expect(tabFolderStore.scanFolder(sourceDir).problem).toBe("holds-linked");
    expect(() => tabFolderStore.addScanned(tabFolderStore.scanFolder(root).scanId)).toThrow("already-linked");
  });

  it("keeps the tabs of a folder whose disk is gone, and hides them until it is back", () => {
    const folder = link();
    const id = idOf("Eric Johnson - Cliffs of Dover.gp5");
    const away = `${root} (unplugged)`;
    fs.renameSync(root, away);
    expect(tabFolderStore.listAll()).toEqual({
      folders: [expect.objectContaining({ id: folder.id, available: false, tabCount: 4 })],
      files: [],
    });
    expect(tabFolderStore.readFile(id)).toBeNull();
    fs.renameSync(away, root);
    expect(idOf("Eric Johnson - Cliffs of Dover.gp5")).toBe(id);
  });

  it("unlinks a folder and leaves its files alone", () => {
    const folder = link();
    tabFolderStore.removeFolder(folder.id);
    expect(tabFolderStore.listAll().folders).toEqual([]);
    expect(fs.existsSync(abs("Eric Johnson - Cliffs of Dover.gp5"))).toBe(true);
  });

  it("does not follow a stored path out of the linked folder", () => {
    const folder = link();
    const indexFile = path.join(testUserDataDir, "tab-folders", `${folder.id}.json`);
    const stored = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    const [id] = Object.keys(stored.files);
    stored.files[id].rel = "../outside.gp5";
    fs.writeFileSync(path.join(sourceDir, "outside.gp5"), "outside");
    fs.writeFileSync(indexFile, JSON.stringify(stored));
    // Listing first would read the folder again and put the right path back.
    expect(tabFolderStore.resolveFile(id)).not.toBe(path.join(sourceDir, "outside.gp5"));
  });

  it("rejects a scan that was never made", () => {
    expect(() => tabFolderStore.addScanned("scan_nope")).toThrow("scan-expired");
  });
});
