// Courses the player keeps on this computer: a folder of lesson videos, mapped
// into modules and lessons (courseMapping.js), with where they stopped in each
// one. The files are never copied or uploaded — a course is a pointer to its
// folder plus one JSON file in userData/courses/. Nothing here syncs.
//
// The window is a web page, so it never sees a path: it asks for a lesson by
// id, and resolveFile() answers only for files the scan listed under the
// course's own folder.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { mapFolder } = require("./courseMapping");

const COURSE_DIR_NAME = "courses";

// Ids are generated here, but they come back over IPC and in rq-media:// URLs
// from a web page, so they are checked before they ever become part of a path.
const COURSE_ID_PATTERN = /^cf_[a-z0-9_]+$/;
const FILE_ID_PATTERN = /^[lac]_[a-f0-9]{16}(?:_\d+)?$/;

const CATEGORIES = ["technique", "theory", "hearing", "creativity"];
const MAX_TITLE_LENGTH = 120;

// Guards against pointing the picker at a whole drive, not quotas.
const MAX_DEPTH = 8;
const MAX_FILES = 20000;
// A tab or a PDF read into memory for the window. Videos never come this way —
// they are streamed (courseProtocol.js).
const MAX_READ_BYTES = 100 * 1024 * 1024;
// How much of a file names it. Enough to tell two lessons apart, small enough
// to fingerprint a few hundred of them off a network drive.
const FINGERPRINT_BYTES = 64 * 1024;
// One progress save can add at most this much practice time; the window saves
// every few seconds, so anything larger is a bug or a tampered call.
const MAX_ADDED_MS = 5 * 60 * 1000;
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

function courseDir() {
  return path.join(userDataDir(), COURSE_DIR_NAME);
}
function coursePath(id) {
  return path.join(courseDir(), `${id}.json`);
}

function readCourse(id) {
  if (typeof id !== "string" || !COURSE_ID_PATTERN.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(coursePath(id), "utf8"));
  } catch {
    return null;
  }
}

// Progress is saved every few seconds while a lesson plays: a temp file and a
// rename, so a crash mid-write can't leave half a course behind.
function writeCourse(course) {
  fs.mkdirSync(courseDir(), { recursive: true });
  const target = coursePath(course.id);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(course));
  fs.renameSync(tmp, target);
}

function readAllCourses() {
  let names;
  try {
    names = fs.readdirSync(courseDir());
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(".json"))
    .map((name) => readCourse(name.slice(0, -".json".length)))
    .filter(Boolean);
}

/** Every file under `root`, relative, with forward slashes. */
function walk(root) {
  const files = [];
  const visit = (dir, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) visit(full, depth + 1);
      } else if (entry.isFile()) {
        files.push(path.relative(root, full).split(path.sep).join("/"));
        if (files.length > MAX_FILES) {
          throw new Error("This folder holds too many files. Pick the course folder itself.");
        }
      }
    }
  };
  visit(root, 0);
  return files;
}

const shortHash = (text) => crypto.createHash("sha1").update(text).digest("hex").slice(0, 16);

/**
 * A lesson's id is a fingerprint of the file, not of its name: progress stays
 * with the lesson when the file is renamed or moved inside the course.
 */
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
 * A mapped course (courseMapping.js) as a stored record. `previous` is the
 * record being rescanned: its lesson ids are reused for files that haven't
 * changed, so a rescan doesn't re-read every video.
 */
function buildRecord(mapped, courseRoot, previous) {
  const files = {};
  const signatures = {};
  const known = new Map(
    Object.entries(previous?.signatures ?? {}).map(([fileId, sig]) => [
      `${sig.rel}|${sig.size}|${sig.mtimeMs}`,
      fileId,
    ]),
  );
  const strip = (file) => (mapped.base ? file.slice(mapped.base.length + 1) : file);

  const lessonId = (rel) => {
    const stat = fs.statSync(path.join(courseRoot, rel));
    const reused = known.get(`${rel}|${stat.size}|${stat.mtimeMs}`);
    let id = reused ?? `l_${fingerprint(path.join(courseRoot, rel), stat.size)}`;
    // Two byte-identical files are still two lessons.
    for (let copy = 2; files[id] !== undefined && files[id] !== rel; copy += 1) {
      id = `${id.split("_").slice(0, 2).join("_")}_${copy}`;
    }
    files[id] = rel;
    signatures[id] = { rel, size: stat.size, mtimeMs: stat.mtimeMs };
    return id;
  };
  const attachment = (item) => {
    const rel = strip(item.file);
    const id = `a_${shortHash(rel)}`;
    files[id] = rel;
    return { id, kind: item.kind, title: item.title, ext: path.extname(rel).toLowerCase() };
  };

  const oldLessons = new Map(
    (previous?.modules ?? []).flatMap((mod) => mod.lessons).map((lesson) => [lesson.id, lesson]),
  );
  const modules = mapped.modules.map((mod, index) => ({
    id: `m${index + 1}`,
    title: mod.title,
    lessons: mod.lessons.map((lesson) => {
      const id = lessonId(strip(lesson.file));
      return {
        id,
        title: lesson.title,
        external: lesson.external,
        durationSec: oldLessons.get(id)?.durationSec ?? null,
        // Other videos of the same lesson (its slow take, a performance).
        variants: lesson.variants.map((variant) => ({
          id: lessonId(strip(variant.file)),
          title: variant.title,
          external: variant.external,
        })),
        attachments: lesson.attachments.map(attachment),
      };
    }),
    materials: mod.materials.map(attachment),
  }));

  let cover = null;
  if (mapped.cover) {
    const rel = strip(mapped.cover);
    cover = `c_${shortHash(rel)}`;
    files[cover] = rel;
  }

  return { modules, materials: mapped.materials.map(attachment), cover, files, signatures };
}

const lessonsOf = (course) => course.modules.flatMap((mod) => mod.lessons);

const isAvailable = (course) => {
  try {
    return fs.statSync(course.rootPath).isDirectory();
  } catch {
    return false;
  }
};

/** What the window gets: the course without its paths. */
function toPublic(course) {
  const { rootPath: _rootPath, files: _files, signatures: _signatures, ...rest } = course;
  return { ...rest, source: "folder", available: isAvailable(course) };
}

// ── Scanning ─────────────────────────────────────────────────────────────────

// A scan is shown to the player before anything is saved; the mapped result
// waits here under an id, so "add" doesn't take a second path from the page.
const pendingScans = new Map();

function scanFolder(folderPath) {
  if (typeof folderPath !== "string" || !path.isAbsolute(folderPath)) {
    throw new Error("Pick a folder to add.");
  }
  let stat;
  try {
    stat = fs.statSync(folderPath);
  } catch {
    throw new Error("That folder can't be opened.");
  }
  if (!stat.isDirectory()) throw new Error("Pick a folder, not a file.");

  const rootName = path.basename(folderPath) || folderPath;
  const mapped = mapFolder(rootName, walk(folderPath));
  const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  pendingScans.set(scanId, { rootPath: folderPath, mapped });
  while (pendingScans.size > MAX_PENDING_SCANS) {
    pendingScans.delete(pendingScans.keys().next().value);
  }

  return {
    scanId,
    rootName,
    courses: mapped.courses.map((course) => ({
      title: course.title,
      hasCover: course.cover !== null,
      modules: course.modules.map((mod) => ({
        title: mod.title,
        lessons: mod.lessons.map((lesson) => ({
          title: lesson.title,
          external: lesson.external,
          files: lesson.attachments.length + lesson.variants.length,
        })),
        files: mod.materials.length,
      })),
      files: course.materials.length,
    })),
    skipped: mapped.skipped.map((item) => path.basename(item.file)),
  };
}

const cleanTitle = (value, fallback) => {
  const title = typeof value === "string" ? value.trim().slice(0, MAX_TITLE_LENGTH) : "";
  return title || fallback;
};
const cleanCategory = (value, fallback) => (CATEGORIES.includes(value) ? value : fallback);
/** Every category the course's time goes to, known ones only, each once; the first is the main one. */
const cleanCategories = (value, fallback) => {
  const list = Array.isArray(value) ? [...new Set(value.filter((item) => CATEGORIES.includes(item)))] : [];
  return list.length > 0 ? list : fallback;
};

/**
 * Saves the courses of a scan the player confirmed.
 * @param {{ index: number, title?: string, category?: string, categories?: string[] }[]} choices
 */
function addScanned(scanId, choices) {
  const scan = pendingScans.get(scanId);
  if (!scan) throw new Error("That folder was scanned too long ago. Add it again.");
  pendingScans.delete(scanId);

  const existing = readAllCourses();
  const added = [];
  for (const choice of Array.isArray(choices) ? choices : []) {
    const mapped = scan.mapped.courses[choice?.index];
    if (!mapped) continue;
    const courseRoot = mapped.base ? path.join(scan.rootPath, ...mapped.base.split("/")) : scan.rootPath;
    // The same folder twice is one course: refresh it, keep its progress.
    const previous = existing.find((course) => path.resolve(course.rootPath) === path.resolve(courseRoot));
    const built = buildRecord(mapped, courseRoot, previous);
    const course = {
      id: previous?.id ?? `cf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: cleanTitle(choice.title, mapped.title),
      rootPath: courseRoot,
      category: cleanCategory(choice.category, previous?.category ?? "technique"),
      addedAt: previous?.addedAt ?? Date.now(),
      progress: previous?.progress ?? {},
      newLessonIds: [],
      lastLessonId: previous?.lastLessonId ?? null,
      lastPlayedAt: previous?.lastPlayedAt ?? null,
      practicedMs: previous?.practicedMs ?? 0,
      ...built,
    };
    course.categories = cleanCategories(choice.categories, previous?.categories ?? [course.category]);
    course.category = course.categories[0];
    writeCourse(course);
    added.push(toPublic(course));
  }
  return added;
}

/** Re-reads the course folder. Lessons that weren't there before come back flagged as new. */
function rescanCourse(id) {
  const course = readCourse(id);
  if (!course || !isAvailable(course)) return course ? toPublic(course) : null;

  const { courses } = mapFolder(path.basename(course.rootPath), walk(course.rootPath), { single: true });
  // Every lesson gone usually means the wrong disk is mounted, not an empty
  // course: keep what we have.
  if (courses.length !== 1) return toPublic(course);

  // The lessons may have moved under a new wrapper folder since the last scan;
  // paths are stored relative to wherever the course now starts.
  const [mapped] = courses;
  const rootPath = mapped.base ? path.join(course.rootPath, ...mapped.base.split("/")) : course.rootPath;
  const built = buildRecord(mapped, rootPath, course);
  const before = new Set(lessonsOf(course).map((lesson) => lesson.id));
  const after = built.modules.flatMap((mod) => mod.lessons).map((lesson) => lesson.id);
  const stillNew = (course.newLessonIds ?? []).filter((lessonId) => after.includes(lessonId));
  const updated = {
    ...course,
    ...built,
    rootPath,
    newLessonIds: [...new Set([...stillNew, ...after.filter((lessonId) => !before.has(lessonId))])],
  };
  writeCourse(updated);
  return toPublic(updated);
}

// ── Reading and progress ─────────────────────────────────────────────────────

function listCourses() {
  return readAllCourses()
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt))
    .map(toPublic);
}

function getCourse(id) {
  const course = readCourse(id);
  return course ? toPublic(course) : null;
}

/**
 * Where the player is in a lesson. `addMs` is practice time since the last
 * save — the course's own running total, shown on its page.
 */
function saveProgress(id, lessonId, patch) {
  const course = readCourse(id);
  if (!course || !lessonsOf(course).some((lesson) => lesson.id === lessonId)) return null;

  const current = course.progress[lessonId] ?? { pos: 0, done: false };
  const pos = Number.isFinite(patch?.pos) ? Math.max(0, patch.pos) : current.pos;
  const done = typeof patch?.done === "boolean" ? patch.done : current.done;
  const addMs = Number.isFinite(patch?.addMs) ? Math.min(Math.max(patch.addMs, 0), MAX_ADDED_MS) : 0;

  course.progress[lessonId] = { pos, done, at: Date.now() };
  // A lesson ticked off from the list was not played: "Resume" stays where it was.
  if (patch?.touch !== false) {
    course.lastLessonId = lessonId;
    course.lastPlayedAt = Date.now();
  }
  course.practicedMs = (course.practicedMs ?? 0) + addMs;
  course.newLessonIds = (course.newLessonIds ?? []).filter((newId) => newId !== lessonId);
  writeCourse(course);
  return toPublic(course);
}

/** The window measures a video's length the first time it loads it. */
function setDuration(id, lessonId, seconds) {
  const course = readCourse(id);
  const lesson = course && lessonsOf(course).find((item) => item.id === lessonId);
  if (!lesson || !Number.isFinite(seconds) || seconds <= 0) return;
  lesson.durationSec = Math.round(seconds);
  writeCourse(course);
}

function updateCourse(id, patch) {
  const course = readCourse(id);
  if (!course) return null;
  course.title = cleanTitle(patch?.title, course.title);
  const categories = cleanCategories(
    patch?.categories ?? (patch?.category ? [patch.category] : undefined),
    course.categories ?? [course.category],
  );
  course.categories = categories;
  course.category = categories[0];
  writeCourse(course);
  return toPublic(course);
}

/** Forgets the course. The folder and everything in it stay where they are. */
function removeCourse(id) {
  if (!readCourse(id)) return;
  fs.rmSync(coursePath(id), { force: true });
}

/** Absolute path of one of the course's own files, or null. */
function resolveFile(id, fileId) {
  if (typeof fileId !== "string" || !FILE_ID_PATTERN.test(fileId)) return null;
  const course = readCourse(id);
  const rel = course?.files?.[fileId];
  if (typeof rel !== "string") return null;

  const root = path.resolve(course.rootPath);
  const target = path.resolve(root, ...rel.split("/"));
  // The index is a file on disk someone could edit: a stored "../.." must not
  // turn a lesson id into a way out of the course folder.
  const inside = path.relative(root, target);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) return null;
  try {
    return fs.statSync(target).isFile() ? target : null;
  } catch {
    return null;
  }
}

/** { name, data } of a tab or a PDF, or null when it is gone or too big to hand over whole. */
function readFile(id, fileId) {
  const target = resolveFile(id, fileId);
  if (!target) return null;
  if (fs.statSync(target).size > MAX_READ_BYTES) return null;
  return { name: path.basename(target), data: fs.readFileSync(target) };
}

/** The course folder, for "show in folder". Null when the disk isn't there. */
function rootPathOf(id) {
  const course = readCourse(id);
  return course && isAvailable(course) ? course.rootPath : null;
}

module.exports = {
  CATEGORIES,
  scanFolder,
  addScanned,
  rescanCourse,
  listCourses,
  getCourse,
  saveProgress,
  setDuration,
  updateCourse,
  removeCourse,
  resolveFile,
  readFile,
  rootPathOf,
  _setUserDataDirForTests,
};
