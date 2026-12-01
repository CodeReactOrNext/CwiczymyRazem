// Turns the flat list of files under a picked folder into courses → modules →
// lessons, with the PDFs, tabs and backing tracks that belong to each lesson.
// Pure: no fs, no electron — courseStore.js walks the disk and hands the
// relative paths in, and the tests feed it plain arrays.
//
// The rules, in the order they apply:
//   - a wrapper folder with a single child is skipped ("Course (Udemy)/Course/…");
//   - a folder whose subfolders hold further lesson folders is several courses;
//   - every folder that holds lessons is a module, sorted the way a person reads
//     numbers ("2 -" before "10 -");
//   - a second video named after a lesson ("Lick_01_Slow.mp4" beside
//     "Lick_01.mp4") is another take of that lesson, not a lesson of its own;
//   - a file next to a lesson is attached to it when it shares the lesson's
//     number or its name starts with the lesson's; the rest of a module's
//     files are its materials.
"use strict";

const VIDEO_PLAYABLE = new Set([".mp4", ".m4v", ".webm", ".mov", ".mkv"]);
// Chromium has no decoder for these: the lesson is listed, but opens in the
// system player.
const VIDEO_EXTERNAL = new Set([".avi", ".wmv", ".flv", ".mpg", ".mpeg"]);
const AUDIO = new Set([".mp3", ".wav", ".m4a", ".flac", ".ogg"]);
const TAB = new Set([".gp3", ".gp4", ".gp5", ".gpx", ".gp"]);
const IMAGE = new Set([".jpg", ".jpeg", ".png", ".webp"]);
// A download the browser or a torrent client hasn't finished writing.
const PARTIAL = new Set([".part", ".crdownload", ".download", ".tmp", ".!qb"]);

const COVER_NAMES = ["cover", "folder", "poster", "thumbnail", "thumb", "front"];

// Words that sit in front of a lesson or module number: "Lesson 03", "Section 2".
const ORDER_WORDS =
  "lesson|lekcja|part|chapter|module|section|sekcja|week|day|unit|video|vid|episode|ep|rozdzial|rozdział|czesc|część";

// "14. The solo", "1 - Getting started", "Lesson_03_Box", "[02] Intro", "01-Intro".
// A number glued to a word by a hyphen ("12-bar blues") only counts when the
// folder's other files are numbered too — see `stripsNumbers`.
const ORDER_PATTERN = new RegExp(
  `^\\s*[\\[(]?\\s*(?:(?:${ORDER_WORDS})[\\s_.-]*)?(\\d{1,4})(?:\\s*[.)\\]:_]+\\s*|\\s*-\\s+|\\s+-\\s*|-(?=[^\\d\\s])|\\s+|$)(.*)$`,
  "i",
);

const extOf = (name) => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
};

const stemOf = (name) => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? name : name.slice(0, dot);
};

const baseOf = (relPath) => relPath.slice(relPath.lastIndexOf("/") + 1);
const dirOf = (relPath) => {
  const slash = relPath.lastIndexOf("/");
  return slash === -1 ? "" : relPath.slice(0, slash);
};

const naturalCompare = (a, b) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/** What a file is to a course: a lesson, something that hangs off one, or noise. */
function classify(relPath) {
  const name = baseOf(relPath);
  const lower = name.toLowerCase();
  if (relPath.split("/").some((part) => part.startsWith(".") || part === "__MACOSX")) return "junk";
  if (lower === "thumbs.db" || lower === "desktop.ini") return "junk";
  const ext = extOf(name);
  if (PARTIAL.has(ext)) return "partial";
  if (VIDEO_PLAYABLE.has(ext)) return "video";
  if (VIDEO_EXTERNAL.has(ext)) return "video-external";
  if (AUDIO.has(ext)) return "audio";
  if (TAB.has(ext)) return "tab";
  if (ext === ".pdf") return "pdf";
  if (IMAGE.has(ext)) return "image";
  return "other";
}

/** `{ order, rest }` — the leading lesson number, and the name without it. */
function parseOrder(stem) {
  const match = ORDER_PATTERN.exec(stem);
  if (!match) return { order: null, rest: stem };
  return { order: Number(match[1]), rest: match[2] };
}

/** A file or folder name as a title: no tags, no underscores, no stray separators. */
function tidy(text) {
  let out = text
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:\d{3,4}p|hd|sd|4k|x26[45]|h\.?26[45]|web-?dl|[a-z]*rip)\)/gi, " ")
    .replace(/\b(?:2160p|1080p|720p|480p|360p)\b/gi, " ")
    .replace(/_/g, " ");
  // "Intro.to.the.blues" — dots stand in for spaces only when there are no spaces.
  if (!/\s/.test(out.trim())) out = out.replace(/\./g, " ");
  return out
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:.]+|[\s\-–—:.]+$/g, "");
}

/** The title shown for a name, with its number taken off when `stripNumber` says so. */
function cleanTitle(stem, stripNumber) {
  const { order, rest } = parseOrder(stem);
  const stripped = stripNumber && order !== null ? tidy(rest) : "";
  return stripped || tidy(stem) || stem.trim();
}

/**
 * A name as lowercase words: "Lick_01_Slow" → "lick 01 slow". Names are
 * compared word by word, so "Lick 1" is the start of "Lick 1 tab" but not of
 * "Lick 10".
 */
const words = (text) =>
  tidy(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Whether `name` is `start` plus at least one more word. */
const continues = (name, start) => start.length > 0 && name.startsWith(`${start} `);

// What a second video of the same lesson is usually called: "Lick 01 Slow",
// "Solo 80bpm", "Riff Performance".
const VARIANT_WORDS =
  /^(?:slow(?:er|ly)?|fast(?:er)?|full|half|normal|original|(?:full|half|slow|normal|original) ?(?:speed|tempo)|performance|demo|play ?through|breakdown|explanation|\d{2,3} ?(?:bpm|percent))$/;

/**
 * Splits a folder's videos into lessons and the extra takes that belong to
 * them. "Lick_01_Slow.mp4" beside "Lick_01.mp4" is the same lick again, not
 * lesson two. A video is a take of another when its name is the other's name
 * plus a tail, and that tail either reads like a take ("Slow") or repeats
 * across the folder — "Intro to scales" stays its own lesson next to "Intro".
 */
function groupTakes(entries) {
  const items = entries.map((entry) => ({ entry, name: words(stemOf(baseOf(entry.file))) }));
  const links = new Map();
  for (const item of items) {
    const base = items
      .filter((other) => other !== item && continues(item.name, other.name))
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (base) links.set(item, { base, tail: item.name.slice(base.name.length + 1) });
  }
  const tailCounts = new Map();
  for (const { tail } of links.values()) tailCounts.set(tail, (tailCounts.get(tail) ?? 0) + 1);
  for (const [item, { tail }] of links) {
    if (!VARIANT_WORDS.test(tail) && tailCounts.get(tail) < 2) links.delete(item);
  }

  // A take of a take ("Lick 01 Slow Loop") still belongs to the first video.
  const rootOf = (item) => {
    let root = item;
    while (links.has(root)) root = links.get(root).base;
    return root;
  };
  return items
    .filter((item) => !links.has(item))
    .map((item) => ({
      entry: item.entry,
      takes: items
        .filter((other) => links.has(other) && rootOf(other) === item)
        .map((other) => {
          const tail = other.name.slice(item.name.length + 1);
          return { entry: other.entry, title: tail.charAt(0).toUpperCase() + tail.slice(1), name: other.name };
        }),
    }));
}

/**
 * Numbers come off only when most of the names carry one. A lone "12-bar blues"
 * among unnumbered files keeps its 12.
 */
function stripsNumbers(stems) {
  if (stems.length === 0) return false;
  const numbered = stems.filter((stem) => parseOrder(stem).order !== null).length;
  return numbered / stems.length >= 0.6;
}

const ATTACHMENT_KINDS = new Set(["pdf", "tab", "audio"]);
// The order a lesson's files are listed in: what to read, then what to play along to.
const KIND_ORDER = ["pdf", "tab", "audio"];

function toAttachment(file, kind, stripNumber) {
  return { kind, file, title: cleanTitle(stemOf(baseOf(file)), stripNumber) };
}

/**
 * The one lesson a file belongs to, or null. In order: the lesson with the
 * same number in front; the lesson (or one of its takes) with the same name;
 * the lesson whose name the file's name starts with, longest first, so
 * "Lick_01_tab.gp5" goes to "Lick 01"; and last, a lesson whose name starts
 * with the file's. A tie between two lessons is no match.
 */
function matchLesson(file, lessons) {
  const stem = stemOf(baseOf(file));
  const { order, rest } = parseOrder(stem);
  if (order !== null) {
    const sameNumber = lessons.filter((lesson) => lesson.order === order);
    if (sameNumber.length === 1) return sameNumber[0];
  }

  // With and without its number: "14 Shuffle solo" may sit beside "Shuffle solo.mp4".
  const names = [...new Set([words(stem), ...(order !== null ? [words(rest)] : [])])].filter(Boolean);
  const only = (matches) => (new Set(matches).size === 1 ? matches[0] : null);

  const exact = lessons.filter((lesson) => lesson.names.some((name) => names.includes(name)));
  if (exact.length > 0) return only(exact);

  let longest = 0;
  let owners = [];
  for (const lesson of lessons) {
    for (const lessonName of lesson.names) {
      if (!names.some((name) => continues(name, lessonName))) continue;
      if (lessonName.length > longest) {
        longest = lessonName.length;
        owners = [lesson];
      } else if (lessonName.length === longest) {
        owners.push(lesson);
      }
    }
  }
  if (owners.length > 0) return only(owners);

  const shorter = lessons.filter((lesson) =>
    names.some((name) => name.length >= 4 && lesson.names.some((lessonName) => continues(lessonName, name))),
  );
  return shorter.length > 0 ? only(shorter) : null;
}

/** One course out of the files under `base` ("" for the picked folder itself). */
function buildCourse(title, base, entries, lessonKinds) {
  const inside = (relPath) => (base ? relPath.slice(base.length + 1) : relPath);
  const isLesson = (entry) => lessonKinds.has(entry.kind);

  const lessonDirs = [...new Set(entries.filter(isLesson).map((entry) => dirOf(entry.file)))].sort(
    (a, b) => (a === base ? -1 : b === base ? 1 : naturalCompare(a, b)),
  );
  const moduleNames = lessonDirs.filter((dir) => dir !== base).map((dir) => baseOf(dir));
  const stripModuleNumbers = stripsNumbers(moduleNames);

  // The module a file falls under: its own folder, or the nearest one above it.
  const moduleDirOf = (file) => {
    let dir = dirOf(file);
    for (;;) {
      if (lessonDirs.includes(dir)) return dir;
      if (dir === base || dir === "") return null;
      dir = dirOf(dir);
    }
  };

  const modules = lessonDirs.map((dir) => {
    const lessonEntries = entries
      .filter((entry) => isLesson(entry) && dirOf(entry.file) === dir)
      // By name without the extension: "Intro" before "Intro to scales".
      .sort((a, b) => naturalCompare(stemOf(baseOf(a.file)), stemOf(baseOf(b.file))));
    const stripNumber = stripsNumbers(lessonEntries.map((entry) => stemOf(baseOf(entry.file))));
    const lessons = groupTakes(lessonEntries).map(({ entry, takes }) => {
      const stem = stemOf(baseOf(entry.file));
      const lessonTitle = cleanTitle(stem, stripNumber);
      return {
        title: lessonTitle,
        file: entry.file,
        external: entry.kind === "video-external",
        // Other videos of the same lesson: the slow take, the performance.
        variants: takes.map((take) => ({
          title: take.title,
          file: take.entry.file,
          external: take.entry.kind === "video-external",
        })),
        attachments: [],
        // Working fields, dropped before the result leaves this module.
        order: stripNumber ? parseOrder(stem).order : null,
        names: [...new Set([words(stem), words(lessonTitle), ...takes.map((take) => take.name)])].filter(Boolean),
      };
    });
    const relative = inside(dir);
    const moduleTitle =
      dir === base
        ? ""
        : relative
            .split("/")
            .map((part) => cleanTitle(part, stripModuleNumbers))
            .join(" · ");
    return { title: moduleTitle, dir, lessons, materials: [], stripNumber };
  });

  const courseMaterials = [];
  const extras = entries
    .filter((entry) => ATTACHMENT_KINDS.has(entry.kind) && !isLesson(entry))
    .sort((a, b) => naturalCompare(a.file, b.file));
  for (const entry of extras) {
    const mod = modules.find((candidate) => candidate.dir === moduleDirOf(entry.file));
    if (!mod) {
      courseMaterials.push(toAttachment(entry.file, entry.kind, false));
      continue;
    }
    const lesson = matchLesson(entry.file, mod.lessons);
    if (lesson) lesson.attachments.push(toAttachment(entry.file, entry.kind, mod.stripNumber));
    else mod.materials.push(toAttachment(entry.file, entry.kind, false));
  }

  const rootImages = entries
    .filter((entry) => entry.kind === "image" && dirOf(entry.file) === base)
    .map((entry) => entry.file);
  const named = rootImages.find((file) =>
    COVER_NAMES.includes(stemOf(baseOf(file)).toLowerCase()),
  );
  const cover = named ?? (rootImages.length === 1 ? rootImages[0] : null);

  return {
    title,
    base,
    cover,
    modules: modules.map((mod) => ({
      title: mod.title,
      lessons: mod.lessons.map(({ title: lessonTitle, file, external, variants, attachments }) => ({
        title: lessonTitle,
        file,
        external,
        variants,
        attachments: [...attachments].sort(
          (a, b) =>
            KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
            naturalCompare(words(a.title), words(b.title)),
        ),
      })),
      materials: mod.materials,
    })),
    materials: courseMaterials,
  };
}

/**
 * @param {string} rootName  name of the folder the player picked
 * @param {string[]} files   every file under it, relative, with forward slashes
 * @param {{ single?: boolean }} [options]  `single` keeps everything in one
 *   course — a rescan of a folder that is already one must not split it.
 * @returns {{ courses: object[], skipped: { file: string, reason: "partial" }[] }}
 */
function mapFolder(rootName, files, options = {}) {
  const entries = files.map((file) => ({ file, kind: classify(file) }));
  const skipped = entries
    .filter((entry) => entry.kind === "partial")
    .map((entry) => ({ file: entry.file, reason: "partial" }));

  // A folder with no video at all is an audio course; otherwise audio files
  // are backing tracks that hang off the video lessons.
  const hasVideo = entries.some((entry) => entry.kind === "video" || entry.kind === "video-external");
  const lessonKinds = new Set(hasVideo ? ["video", "video-external"] : ["audio"]);
  const lessonDirs = [
    ...new Set(entries.filter((entry) => lessonKinds.has(entry.kind)).map((entry) => dirOf(entry.file))),
  ];
  if (lessonDirs.length === 0) return { courses: [], skipped };

  const under = (dir, base) => base === "" || dir === base || dir.startsWith(`${base}/`);
  const childOf = (dir, base) => (base ? dir.slice(base.length + 1) : dir).split("/")[0];

  // Walk down through wrapper folders that hold nothing but one subfolder.
  let base = "";
  for (;;) {
    if (lessonDirs.includes(base)) break;
    const tops = new Set(lessonDirs.map((dir) => childOf(dir, base)));
    if (tops.size !== 1) break;
    const [only] = tops;
    base = base ? `${base}/${only}` : only;
  }

  const rootTitle = tidy(rootName) || rootName;
  const within = (courseBase) => entries.filter((entry) => under(dirOf(entry.file), courseBase));

  if (lessonDirs.includes(base)) {
    return { courses: [buildCourse(rootTitle, base, within(base), lessonKinds)], skipped };
  }

  const depthBelow = (dir) => (base ? dir.slice(base.length + 1) : dir).split("/").length;
  const nested = lessonDirs.some((dir) => depthBelow(dir) >= 2);
  if (!nested || options.single) {
    return { courses: [buildCourse(rootTitle, base, within(base), lessonKinds)], skipped };
  }

  const tops = [...new Set(lessonDirs.map((dir) => childOf(dir, base)))].sort(naturalCompare);
  const courses = tops.map((top) => {
    const courseBase = base ? `${base}/${top}` : top;
    return buildCourse(tidy(top) || top, courseBase, within(courseBase), lessonKinds);
  });
  return { courses, skipped };
}

module.exports = {
  mapFolder,
  classify,
  parseOrder,
  cleanTitle,
  VIDEO_PLAYABLE,
  VIDEO_EXTERNAL,
  AUDIO,
  TAB,
  IMAGE,
};
