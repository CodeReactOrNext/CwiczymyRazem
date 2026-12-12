// Folders of tabs the player keeps on this computer (a "Transcriptions" folder
// that Guitar Pro also reads, synced by Google Drive, say), linked to My Shelf.
// Nothing is copied or uploaded: a link is a pointer to the folder plus one JSON
// file in userData/tab-folders/. Every listing reads the folder again, so a tab
// saved in Guitar Pro shows up the next time the shelf opens.
//
// The window is a web page, so it never sees a path: it names a tab by id, and
// resolveFile() answers only for files the scan found under a linked folder.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

const LINK_DIR_NAME = "tab-folders";

// Ids are generated here, but they come back over IPC from a web page, so they
// are checked before they ever become part of a path.
const LINK_ID_PATTERN = /^tfl_[a-z0-9_]+$/;
// A tab's id is what a song stores when the tab is pinned to it (`gpFileId`),
// so it must stay put while the file changes; see scanTabs().
const FILE_ID_PATTERN = /^gpf_[a-f0-9]{16}(?:_\d+)?$/;

const TAB_EXTENSIONS = [".gp3", ".gp4", ".gp5", ".gpx", ".gp"];

// Guards against linking a whole drive, not quotas.
const MAX_DEPTH = 8;
const MAX_ENTRIES = 50000;
// Same guard as gpFileStore.js: a video renamed to .gp has no business in the parser.
const MAX_READ_BYTES = 100 * 1024 * 1024;
// Enough to tell two tabs apart; most tabs are smaller than this whole.
const FINGERPRINT_BYTES = 64 * 1024;
const MAX_PENDING_SCANS = 5;

// Test-only seam — same reason as gpFileStore.js: electron's `app` module
// doesn't exist under plain Node/Vitest, so tests inject a temp directory here.
let userDataDirOverride = null;
function _setUserDataDirForTests(dir) {
  userDataDirOverride = dir;
}
function userDataDir() {
  return userDataDirOverride ?? app.getPath("userData");
}

function linkDir() {
  return path.join(userDataDir(), LINK_DIR_NAME);
}
function linkPath(id) {
  return path.join(linkDir(), `${id}.json`);
}

function readLink(id) {
  if (typeof id !== "string" || !LINK_ID_PATTERN.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(linkPath(id), "utf8"));
  } catch {
    return null;
  }
}

function writeLink(link) {
  fs.mkdirSync(linkDir(), { recursive: true });
  const target = linkPath(link.id);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(link));
  fs.renameSync(tmp, target);
}

function readAllLinks() {
  let names;
  try {
    names = fs.readdirSync(linkDir());
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(".json"))
    .map((name) => readLink(name.slice(0, -".json".length)))
    .filter(Boolean)
    .sort((a, b) => a.addedAt - b.addedAt);
}

const isTabName = (name) => {
  const lower = name.toLowerCase();
  return TAB_EXTENSIONS.some((ext) => lower.endsWith(ext));
};

/**
 * Every tab under `root`, relative, with forward slashes, sorted. Hidden
 * entries are skipped: they include the "._name.gp5" twins macOS leaves on
 * synced and external drives, which are not tabs at all.
 */
function walkTabs(root) {
  const tabs = [];
  let entriesSeen = 0;
  const visit = (dir, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      entriesSeen += 1;
      if (entriesSeen > MAX_ENTRIES) throw new Error("too-many-files");
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) visit(full, depth + 1);
      } else if (entry.isFile() && isTabName(entry.name)) {
        tabs.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  };
  visit(root, 0);
  return tabs.sort();
}

function fingerprint(absPath, size) {
  const length = Math.min(size, FINGERPRINT_BYTES);
  const head = Buffer.alloc(length);
  if (length > 0) {
    const fd = fs.openSync(absPath, "r");
    try {
      fs.readSync(fd, head, 0, length, 0);
    } finally {
      fs.closeSync(fd);
    }
  }
  return crypto.createHash("sha1").update(String(size)).update(head).digest("hex").slice(0, 16);
}

/**
 * The tabs of a folder as `{ [fileId]: { rel, size, mtimeMs, hash } }`.
 *
 * A song keeps the id of the tab pinned to it, so an id follows the tab:
 * - a file still at its path keeps its id, however much it was edited;
 * - a file that disappeared from one path and appeared, unchanged, at another
 *   (renamed or moved inside the folder) keeps its id too.
 * Only a new file gets a new id, made from its content.
 *
 * `previous` is the last scan of this folder; `takenElsewhere` the ids of the
 * other linked folders, so a copy of the same tab there doesn't clash.
 */
function scanTabs(root, previous = {}, takenElsewhere = new Set()) {
  const byRel = new Map(Object.entries(previous).map(([id, sig]) => [sig.rel, { id, ...sig }]));
  const files = {};
  const fresh = [];

  for (const rel of walkTabs(root)) {
    let stat;
    try {
      stat = fs.statSync(path.join(root, ...rel.split("/")));
    } catch {
      continue;
    }
    const known = byRel.get(rel);
    const unchanged = known && known.size === stat.size && known.mtimeMs === stat.mtimeMs;
    let hash;
    try {
      hash = unchanged ? known.hash : fingerprint(path.join(root, ...rel.split("/")), stat.size);
    } catch {
      // Unreadable right now (a sync client holding it, an offline placeholder).
      continue;
    }
    const sig = { rel, size: stat.size, mtimeMs: stat.mtimeMs, hash };
    if (known) files[known.id] = sig;
    else fresh.push(sig);
  }

  // Ids of files that are gone from where they were, by the content they had.
  const orphans = new Map();
  for (const [id, sig] of Object.entries(previous)) {
    if (files[id]) continue;
    if (!orphans.has(sig.hash)) orphans.set(sig.hash, []);
    orphans.get(sig.hash).push(id);
  }
  const taken = (id) => files[id] !== undefined || previous[id] !== undefined || takenElsewhere.has(id);

  for (const sig of fresh) {
    let id = orphans.get(sig.hash)?.shift();
    if (!id) {
      id = `gpf_${sig.hash}`;
      // Two byte-identical files are still two tabs.
      for (let copy = 2; taken(id); copy += 1) id = `gpf_${sig.hash}_${copy}`;
    }
    files[id] = sig;
  }
  return files;
}

const isAvailable = (link) => {
  try {
    return fs.statSync(link.rootPath).isDirectory();
  } catch {
    return false;
  }
};

const idsOf = (links) => new Set(links.flatMap((link) => Object.keys(link.files ?? {})));

/** A scan's summary for the window: how many tabs, and where they sit. */
function summarize(name, rels) {
  const counts = new Map();
  let loose = 0;
  for (const rel of rels) {
    const slash = rel.indexOf("/");
    if (slash < 0) loose += 1;
    else {
      const top = rel.slice(0, slash);
      counts.set(top, (counts.get(top) ?? 0) + 1);
    }
  }
  return {
    name,
    tabCount: rels.length,
    folders: [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([folderName, count]) => ({ name: folderName, tabCount: count })),
    looseCount: loose,
  };
}

const sameOrInside = (child, parent) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/** Why a folder can't be linked next to the ones already on the shelf, or null. */
function overlapWith(folderPath, links) {
  for (const link of links) {
    if (path.resolve(link.rootPath) === path.resolve(folderPath)) return { problem: "already-linked", other: link.name };
    if (sameOrInside(folderPath, link.rootPath)) return { problem: "inside-linked", other: link.name };
    if (sameOrInside(link.rootPath, folderPath)) return { problem: "holds-linked", other: link.name };
  }
  return null;
}

// ── Linking ──────────────────────────────────────────────────────────────────

// A scan is shown to the player before anything is saved; the folder waits
// here under an id, so "link" doesn't take a path from the page.
const pendingScans = new Map();

/** Previews a folder: nothing is saved until addScanned(). */
function scanFolder(folderPath) {
  if (typeof folderPath !== "string" || !path.isAbsolute(folderPath)) throw new Error("not-a-folder");
  let stat;
  try {
    stat = fs.statSync(folderPath);
  } catch {
    throw new Error("not-a-folder");
  }
  if (!stat.isDirectory()) throw new Error("not-a-folder");

  const name = path.basename(folderPath) || folderPath;
  const rels = walkTabs(folderPath);
  const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  pendingScans.set(scanId, { rootPath: folderPath, name });
  while (pendingScans.size > MAX_PENDING_SCANS) {
    pendingScans.delete(pendingScans.keys().next().value);
  }
  const overlap = overlapWith(folderPath, readAllLinks());
  return {
    scanId,
    ...summarize(name, rels),
    problem: overlap?.problem ?? null,
    otherFolder: overlap?.other ?? null,
  };
}

/** Links a scanned folder; resolves it as listAll() shows folders. */
function addScanned(scanId) {
  const scan = pendingScans.get(scanId);
  if (!scan) throw new Error("scan-expired");
  pendingScans.delete(scanId);

  const links = readAllLinks();
  const overlap = overlapWith(scan.rootPath, links);
  if (overlap) throw new Error(overlap.problem);

  const files = scanTabs(scan.rootPath, {}, idsOf(links));
  const link = {
    id: `tfl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: scan.name,
    rootPath: scan.rootPath,
    addedAt: Date.now(),
    scannedAt: Date.now(),
    files,
  };
  writeLink(link);
  return toPublicFolder(link, true);
}

/** Forgets the folder. The folder and every tab in it stay where they are. */
function removeFolder(id) {
  if (!readLink(id)) return;
  fs.rmSync(linkPath(id), { force: true });
}

// ── Listing ──────────────────────────────────────────────────────────────────

function toPublicFolder(link, available) {
  const rels = Object.values(link.files ?? {}).map((sig) => sig.rel);
  return {
    id: link.id,
    name: link.name,
    available,
    tabCount: rels.length,
    folderCount: new Set(rels.filter((rel) => rel.includes("/")).map((rel) => rel.split("/")[0])).size,
  };
}

/** Reads one linked folder again; writes the link only when something changed. */
function refresh(link, takenElsewhere) {
  let files;
  try {
    files = scanTabs(link.rootPath, link.files ?? {}, takenElsewhere);
  } catch {
    return link;
  }
  if (JSON.stringify(files) === JSON.stringify(link.files ?? {})) return link;
  const next = { ...link, files, scannedAt: Date.now() };
  writeLink(next);
  return next;
}

/**
 * Every linked folder, read again, and the tabs in the ones that are there.
 * A folder whose disk isn't mounted keeps its tabs for when it is back.
 */
function listAll() {
  const links = readAllLinks();
  const folders = [];
  const files = [];
  const seen = new Set();
  for (const stored of links) {
    const available = isAvailable(stored);
    const others = idsOf(links.filter((other) => other.id !== stored.id));
    const link = available ? refresh(stored, others) : stored;
    folders.push(toPublicFolder(link, available));
    if (!available) continue;
    for (const [id, sig] of Object.entries(link.files ?? {})) {
      if (seen.has(id)) continue;
      seen.add(id);
      const slash = sig.rel.lastIndexOf("/");
      files.push({
        id,
        folderId: link.id,
        name: sig.rel.slice(slash + 1),
        dir: slash < 0 ? "" : sig.rel.slice(0, slash),
        size: sig.size,
        modifiedAt: Math.round(sig.mtimeMs),
      });
    }
  }
  return { folders, files };
}

// ── Reading ──────────────────────────────────────────────────────────────────

function locate(fileId) {
  for (const link of readAllLinks()) {
    const sig = link.files?.[fileId];
    if (sig) return { link, sig };
  }
  return null;
}

function absoluteInside(link, rel) {
  const root = path.resolve(link.rootPath);
  const target = path.resolve(root, ...String(rel).split("/"));
  // The index is a file on disk someone could edit: a stored "../.." must not
  // turn a tab id into a way out of the linked folder.
  const inside = path.relative(root, target);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) return null;
  try {
    return fs.statSync(target).isFile() ? target : null;
  } catch {
    return null;
  }
}

/**
 * Absolute path of a linked tab, or null. A tab moved since the folder was
 * last read is found by reading that folder again.
 */
function resolveFile(fileId) {
  if (typeof fileId !== "string" || !FILE_ID_PATTERN.test(fileId)) return null;
  const found = locate(fileId);
  if (!found || !isAvailable(found.link)) return null;
  const direct = absoluteInside(found.link, found.sig.rel);
  if (direct) return direct;

  const others = idsOf(readAllLinks().filter((other) => other.id !== found.link.id));
  const fresh = refresh(found.link, others);
  const sig = fresh.files?.[fileId];
  return sig ? absoluteInside(fresh, sig.rel) : null;
}

/** { id, name } of a linked tab that is there now, or null. */
function findFile(fileId) {
  const target = resolveFile(fileId);
  return target ? { id: fileId, name: path.basename(target) } : null;
}

/** { id, name, data } of a linked tab, or null when it is gone or implausibly big. */
function readFile(fileId) {
  const target = resolveFile(fileId);
  if (!target) return null;
  if (fs.statSync(target).size > MAX_READ_BYTES) return null;
  return { id: fileId, name: path.basename(target), data: fs.readFileSync(target) };
}

/** The linked folder itself, for "show in folder". Null when its disk isn't there. */
function rootPathOf(id) {
  const link = readLink(id);
  return link && isAvailable(link) ? link.rootPath : null;
}

module.exports = {
  TAB_EXTENSIONS,
  scanFolder,
  addScanned,
  removeFolder,
  listAll,
  resolveFile,
  findFile,
  readFile,
  rootPathOf,
  _setUserDataDirForTests,
};
