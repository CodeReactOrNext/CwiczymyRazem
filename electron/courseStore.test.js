import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import * as courseStore from "./courseStore";

// electron's `app` module only exists inside the real Electron runtime, so use
// the test-only directory override (same approach as gpFileStore.test.js).
const testUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "course-store-test-"));
courseStore._setUserDataDirForTests(testUserDataDir);
const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), "course-store-source-"));

afterAll(() => {
  fs.rmSync(testUserDataDir, { recursive: true, force: true });
  fs.rmSync(sourceDir, { recursive: true, force: true });
});

let courseRoot;
let folderCount = 0;

const write = (rel, content) => {
  const target = path.join(courseRoot, ...rel.split("/"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
};

beforeEach(() => {
  fs.rmSync(path.join(testUserDataDir, "courses"), { recursive: true, force: true });
  folderCount += 1;
  courseRoot = path.join(sourceDir, `Blues ${folderCount}`);
  write("1 - Start/1. Welcome.mp4", "welcome video");
  write("1 - Start/2. Tuning.mp4", "tuning video");
  write("1 - Start/2. Tuning chart.pdf", "pdf bytes");
  write("2 - Lead/3. Bends.mp4", "bends video");
  write("2 - Lead/3 Bends.gp5", "tab bytes");
  write("cover.jpg", "image");
});

const addCourse = (title) => {
  const scan = courseStore.scanFolder(courseRoot);
  const [course] = courseStore.addScanned(scan.scanId, [{ index: 0, title, category: "theory" }]);
  return course;
};
const lessonsOf = (course) => course.modules.flatMap((mod) => mod.lessons);

describe("courseStore", () => {
  it("starts empty", () => {
    expect(courseStore.listCourses()).toEqual([]);
  });

  it("previews a folder without saving anything", () => {
    const scan = courseStore.scanFolder(courseRoot);
    expect(scan.courses).toHaveLength(1);
    expect(scan.courses[0].hasCover).toBe(true);
    expect(scan.courses[0].modules.map((mod) => [mod.title, mod.lessons.map((lesson) => lesson.title)])).toEqual([
      ["Start", ["Welcome", "Tuning"]],
      ["Lead", ["Bends"]],
    ]);
    expect(scan.courses[0].modules[0].lessons[1].files).toBe(1);
    expect(courseStore.listCourses()).toEqual([]);
  });

  it("rejects something that is not a folder", () => {
    expect(() => courseStore.scanFolder(path.join(courseRoot, "cover.jpg"))).toThrow();
    expect(() => courseStore.scanFolder("relative/path")).toThrow();
    expect(() => courseStore.scanFolder(path.join(sourceDir, "missing"))).toThrow();
  });

  it("adds a scanned course and never hands out its paths", () => {
    const course = addCourse("My blues");
    expect(course.title).toBe("My blues");
    expect(course.category).toBe("theory");
    expect(course.available).toBe(true);
    expect(course.cover).toMatch(/^c_/);
    expect(lessonsOf(course)).toHaveLength(3);
    expect(JSON.stringify(course)).not.toContain(courseRoot.replace(/\\/g, "\\\\"));
    expect(course).not.toHaveProperty("rootPath");
    expect(course).not.toHaveProperty("files");
    expect(courseStore.listCourses().map((item) => item.id)).toEqual([course.id]);
  });

  it("a scan can be added only once", () => {
    const scan = courseStore.scanFolder(courseRoot);
    courseStore.addScanned(scan.scanId, [{ index: 0 }]);
    expect(() => courseStore.addScanned(scan.scanId, [{ index: 0 }])).toThrow();
  });

  it("adding the same folder again keeps one course and its progress", () => {
    const first = addCourse("My blues");
    const [lesson] = lessonsOf(first);
    courseStore.saveProgress(first.id, lesson.id, { pos: 42, done: true });

    const again = addCourse("Renamed");
    expect(again.id).toBe(first.id);
    expect(again.progress[lesson.id]).toMatchObject({ pos: 42, done: true });
    expect(courseStore.listCourses()).toHaveLength(1);
  });

  it("saves progress, the last lesson and practice time", () => {
    const course = addCourse();
    const [first, second] = lessonsOf(course);
    courseStore.saveProgress(course.id, first.id, { pos: 12.5, addMs: 5000 });
    const updated = courseStore.saveProgress(course.id, second.id, { pos: 3, done: true, addMs: 2000 });

    expect(updated.progress[first.id]).toMatchObject({ pos: 12.5, done: false });
    expect(updated.progress[second.id]).toMatchObject({ pos: 3, done: true });
    expect(updated.lastLessonId).toBe(second.id);
    expect(updated.practicedMs).toBe(7000);
  });

  it("caps the practice time one save can add and ignores unknown lessons", () => {
    const course = addCourse();
    const [lesson] = lessonsOf(course);
    const updated = courseStore.saveProgress(course.id, lesson.id, { addMs: 60 * 60 * 1000 });
    expect(updated.practicedMs).toBe(5 * 60 * 1000);
    expect(courseStore.saveProgress(course.id, "l_0000000000000000", { pos: 1 })).toBeNull();
  });

  it("stores a measured duration", () => {
    const course = addCourse();
    const [lesson] = lessonsOf(course);
    courseStore.setDuration(course.id, lesson.id, 123.6);
    expect(lessonsOf(courseStore.getCourse(course.id))[0].durationSec).toBe(124);
  });

  it("updates title and category, ignoring bad values", () => {
    const course = addCourse("Old");
    const updated = courseStore.updateCourse(course.id, { title: "  New  ", category: "nope" });
    expect(updated.title).toBe("New");
    expect(updated.category).toBe("theory");
  });

  it("keeps several categories, the first as the main one", () => {
    const course = addCourse();
    expect(course.categories).toEqual(["theory"]);
    const updated = courseStore.updateCourse(course.id, { categories: ["technique", "nope", "theory", "technique"] });
    expect(updated.categories).toEqual(["technique", "theory"]);
    expect(updated.category).toBe("technique");
    expect(courseStore.updateCourse(course.id, { categories: [] }).categories).toEqual(["technique", "theory"]);
  });

  it("ticks a lesson off without moving Resume when told not to", () => {
    const course = addCourse();
    const [first, second] = lessonsOf(course);
    courseStore.saveProgress(course.id, first.id, { pos: 10 });
    const updated = courseStore.saveProgress(course.id, second.id, { done: true, touch: false });
    expect(updated.progress[second.id].done).toBe(true);
    expect(updated.lastLessonId).toBe(first.id);
  });

  it("resolves only the course's own files", () => {
    const course = addCourse();
    const [lesson] = lessonsOf(course);
    expect(courseStore.resolveFile(course.id, lesson.id)).toBe(
      path.join(courseRoot, "1 - Start", "1. Welcome.mp4"),
    );
    expect(courseStore.resolveFile(course.id, "../secrets")).toBeNull();
    expect(courseStore.resolveFile("../other", lesson.id)).toBeNull();
    expect(courseStore.resolveFile(course.id, "l_ffffffffffffffff")).toBeNull();
  });

  it("refuses a stored path that points outside the course folder", () => {
    const course = addCourse();
    const [lesson] = lessonsOf(course);
    const indexPath = path.join(testUserDataDir, "courses", `${course.id}.json`);
    const stored = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    stored.files[lesson.id] = "../outside.mp4";
    fs.writeFileSync(indexPath, JSON.stringify(stored));
    fs.writeFileSync(path.join(sourceDir, "outside.mp4"), "secret");

    expect(courseStore.resolveFile(course.id, lesson.id)).toBeNull();
  });

  it("reads an attachment's bytes", () => {
    const course = addCourse();
    const tab = lessonsOf(course)[2].attachments[0];
    expect(tab.kind).toBe("tab");
    const read = courseStore.readFile(course.id, tab.id);
    expect(read.name).toBe("3 Bends.gp5");
    expect(Buffer.from(read.data).toString()).toBe("tab bytes");
  });

  it("keeps progress when a lesson file is renamed, and flags new lessons", () => {
    const course = addCourse();
    const welcome = lessonsOf(course)[0];
    courseStore.saveProgress(course.id, welcome.id, { pos: 30, done: true });

    fs.renameSync(
      path.join(courseRoot, "1 - Start", "1. Welcome.mp4"),
      path.join(courseRoot, "1 - Start", "1. Hello there.mp4"),
    );
    write("2 - Lead/4. Vibrato.mp4", "vibrato video");

    const rescanned = courseStore.rescanCourse(course.id);
    const lessons = lessonsOf(rescanned);
    expect(lessons.map((lesson) => lesson.title)).toEqual(["Hello there", "Tuning", "Bends", "Vibrato"]);
    expect(lessons[0].id).toBe(welcome.id);
    expect(rescanned.progress[welcome.id]).toMatchObject({ pos: 30, done: true });
    expect(rescanned.newLessonIds).toEqual([lessons[3].id]);

    // Opening the new lesson clears its flag.
    const opened = courseStore.saveProgress(course.id, lessons[3].id, { pos: 1 });
    expect(opened.newLessonIds).toEqual([]);
  });

  it("keeps a lesson's slow take as part of it, playable by its own id", () => {
    write("2 - Lead/3. Bends Slow.mp4", "bends, slowly");
    const course = addCourse();
    const bends = lessonsOf(course).find((lesson) => lesson.title === "Bends");

    expect(lessonsOf(course)).toHaveLength(3);
    expect(bends.variants).toHaveLength(1);
    expect(bends.variants[0]).toMatchObject({ title: "Slow", external: false });
    expect(bends.variants[0].id).not.toBe(bends.id);
    expect(courseStore.resolveFile(course.id, bends.variants[0].id)).toBe(
      path.join(courseRoot, "2 - Lead", "3. Bends Slow.mp4"),
    );
  });

  it("gives two identical files two lesson ids", () => {
    write("2 - Lead/5. Copy.mp4", "bends video");
    const course = addCourse();
    const ids = lessonsOf(course).map((lesson) => lesson.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reports a course whose folder is gone and keeps its progress", () => {
    const course = addCourse();
    const [lesson] = lessonsOf(course);
    courseStore.saveProgress(course.id, lesson.id, { pos: 9 });
    fs.rmSync(courseRoot, { recursive: true, force: true });

    const offline = courseStore.rescanCourse(course.id);
    expect(offline.available).toBe(false);
    expect(lessonsOf(offline)).toHaveLength(3);
    expect(offline.progress[lesson.id].pos).toBe(9);
    expect(courseStore.rootPathOf(course.id)).toBeNull();
  });

  it("removes the course but not the folder", () => {
    const course = addCourse();
    courseStore.removeCourse(course.id);
    expect(courseStore.listCourses()).toEqual([]);
    expect(fs.existsSync(path.join(courseRoot, "cover.jpg"))).toBe(true);
  });
});
