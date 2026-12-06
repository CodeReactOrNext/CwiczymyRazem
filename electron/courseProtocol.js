// rq-media:// — how the window plays a course's video and audio.
//
// The page is served from https://riff.quest, so it cannot load file:// URLs,
// and the other local libraries hand their bytes over IPC into a Blob. That
// works for a 5 MB backing track; a 2 GB lesson has to be streamed, with Range
// support so the player can seek. URLs carry ids, never paths:
//
//   rq-media://course/<courseId>/<fileId>
//
// and courseStore.resolveFile() answers only for files inside that course.
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");

const SCHEME = "rq-media";

const MIME_TYPES = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

const mimeFor = (filePath) => MIME_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";

/** `{ courseId, fileId }` out of an rq-media URL, or null for anything else. */
function parseMediaUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${SCHEME}:` || url.hostname !== "course") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 2) return null;
  return { courseId: decodeURIComponent(parts[0]), fileId: decodeURIComponent(parts[1]) };
}

/**
 * The byte span a Range header asks for. `null` means the whole file,
 * `"unsatisfiable"` a range that starts past its end.
 */
function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  if (size === 0) return "unsatisfiable";

  // "bytes=-500": the last 500 bytes.
  if (match[1] === "") {
    const length = Math.min(Number(match[2]), size);
    return length === 0 ? "unsatisfiable" : { start: size - length, end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/** Must run before the app is ready — Chromium fixes a scheme's privileges at startup. */
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      // `secure` so an https page may load it; `stream` so <video> can seek;
      // `corsEnabled` so a player that asks for CORS (crossOrigin) can get it —
      // the app sound bridge needs that to hear a lesson through Web Audio
      // (see src/utils/audio/appAudioBridge.ts).
      privileges: { standard: true, secure: true, stream: true, corsEnabled: true },
    },
  ]);
}

/**
 * @param {(courseId: string, fileId: string) => string | null} resolveFile
 * @returns {(request: Request) => Response}
 */
function createHandler(resolveFile) {
  return (request) => {
    const target = parseMediaUrl(request.url);
    const filePath = target ? resolveFile(target.courseId, target.fileId) : null;
    if (!filePath) return new Response(null, { status: 404 });

    let size;
    try {
      size = fs.statSync(filePath).size;
    } catch {
      return new Response(null, { status: 404 });
    }

    const range = parseRange(request.headers.get("Range"), size);
    if (range === "unsatisfiable") {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }

    // Echoed for a CORS request (a player with crossOrigin set); without it a
    // cross-origin element feeding Web Audio is silenced. Only the app's own
    // window loads pages in this session.
    const origin = request.headers.get("Origin");
    const headers = {
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
      "Content-Type": mimeFor(filePath),
      "Accept-Ranges": "bytes",
      // The file is already on this disk: Chromium's cache must not copy
      // gigabytes of lessons into the profile folder.
      "Cache-Control": "no-store",
    };
    if (!range) {
      return new Response(Readable.toWeb(fs.createReadStream(filePath)), {
        status: 200,
        headers: { ...headers, "Content-Length": String(size) },
      });
    }
    return new Response(Readable.toWeb(fs.createReadStream(filePath, range)), {
      status: 206,
      headers: {
        ...headers,
        "Content-Length": String(range.end - range.start + 1),
        "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
      },
    });
  };
}

module.exports = { SCHEME, registerScheme, createHandler, parseMediaUrl, parseRange, mimeFor };
