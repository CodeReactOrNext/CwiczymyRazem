import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";

import { createHandler, mimeFor, parseMediaUrl, parseRange } from "./courseProtocol";

describe("parseMediaUrl", () => {
  it("reads the course and file ids", () => {
    expect(parseMediaUrl("rq-media://course/cf_1_abc/l_0123456789abcdef")).toEqual({
      courseId: "cf_1_abc",
      fileId: "l_0123456789abcdef",
    });
  });

  it("rejects other schemes, hosts and shapes", () => {
    expect(parseMediaUrl("https://course/cf_1/l_1")).toBeNull();
    expect(parseMediaUrl("rq-media://other/cf_1/l_1")).toBeNull();
    expect(parseMediaUrl("rq-media://course/cf_1")).toBeNull();
    expect(parseMediaUrl("rq-media://course/cf_1/l_1/extra")).toBeNull();
    expect(parseMediaUrl("not a url")).toBeNull();
  });
});

describe("parseRange", () => {
  it("returns null when the whole file is wanted", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange("items=0-10", 100)).toBeNull();
    expect(parseRange("bytes=-", 100)).toBeNull();
  });

  it("reads open, closed and suffix ranges", () => {
    expect(parseRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=10-19", 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange("bytes=90-500", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-20", 100)).toEqual({ start: 80, end: 99 });
  });

  it("flags a range the file cannot satisfy", () => {
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=50-10", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-", 0)).toBe("unsatisfiable");
  });
});

describe("mimeFor", () => {
  it("knows the lesson formats and falls back for the rest", () => {
    expect(mimeFor("C:/a/Lesson.MP4")).toBe("video/mp4");
    expect(mimeFor("/a/track.mp3")).toBe("audio/mpeg");
    expect(mimeFor("/a/file.xyz")).toBe("application/octet-stream");
  });
});

describe("createHandler", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "course-protocol-test-"));
  const file = path.join(dir, "lesson.mp4");
  fs.writeFileSync(file, Buffer.from("0123456789"));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const handler = createHandler((courseId, fileId) =>
    courseId === "cf_1" && fileId === "l_1" ? file : null,
  );
  const request = (url, range) => new Request(url, range ? { headers: { Range: range } } : undefined);

  it("serves the whole file", async () => {
    const response = handler(request("rq-media://course/cf_1/l_1"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Content-Length")).toBe("10");
    expect(await response.text()).toBe("0123456789");
  });

  it("serves a byte range", async () => {
    const response = handler(request("rq-media://course/cf_1/l_1", "bytes=2-5"));
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 2-5/10");
    expect(await response.text()).toBe("2345");
  });

  it("allows the asking origin for a CORS request, and adds nothing otherwise", () => {
    const cors = handler(new Request("rq-media://course/cf_1/l_1", { headers: { Origin: "https://riff.quest" } }));
    expect(cors.headers.get("Access-Control-Allow-Origin")).toBe("https://riff.quest");
    expect(handler(request("rq-media://course/cf_1/l_1")).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers 416 past the end and 404 for a file it doesn't know", () => {
    expect(handler(request("rq-media://course/cf_1/l_1", "bytes=50-")).status).toBe(416);
    expect(handler(request("rq-media://course/cf_1/l_2")).status).toBe(404);
    expect(handler(request("rq-media://course/cf_9/l_1")).status).toBe(404);
  });
});
