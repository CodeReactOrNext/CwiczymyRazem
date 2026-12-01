import type { Course } from "feature/courses/types/course.types";
import { describe, expect, it } from "vitest";

import {
  courseFraction,
  doneCount,
  findLesson,
  formatClock,
  lessonFraction,
  nextLesson,
  numberedLessons,
  resumeLesson,
} from "./courseProgress";

const lesson = (id: string, durationSec: number | null = 100) => ({
  id,
  title: id,
  external: false,
  durationSec,
  attachments: [],
});

const course = (patch: Partial<Course> = {}): Course => ({
  id: "cf_1",
  title: "Blues",
  source: "folder",
  category: "technique",
  cover: null,
  addedAt: 1,
  modules: [
    { id: "m1", title: "Start", lessons: [lesson("a"), lesson("b")], materials: [] },
    { id: "m2", title: "Lead", lessons: [lesson("c"), lesson("d", null)], materials: [] },
  ],
  materials: [],
  progress: {},
  newLessonIds: [],
  lastLessonId: null,
  lastPlayedAt: null,
  practicedMs: 0,
  available: true,
  ...patch,
});

const done = { pos: 0, done: true, at: 1 };

describe("numberedLessons", () => {
  it("numbers lessons across modules", () => {
    expect(numberedLessons(course()).map((entry) => [entry.number, entry.lesson.id, entry.moduleTitle])).toEqual([
      [1, "a", "Start"],
      [2, "b", "Start"],
      [3, "c", "Lead"],
      [4, "d", "Lead"],
    ]);
    expect(findLesson(course(), "c")?.number).toBe(3);
    expect(findLesson(course(), "zzz")).toBeNull();
  });
});

describe("progress", () => {
  it("counts finished lessons", () => {
    const c = course({ progress: { a: done, c: done, b: { pos: 50, done: false, at: 1 } } });
    expect(doneCount(c)).toBe(2);
    expect(courseFraction(c)).toBe(0.5);
    expect(courseFraction(course({ modules: [] }))).toBe(0);
  });

  it("measures a lesson by its position, when its length is known", () => {
    const c = course({ progress: { a: done, b: { pos: 25, done: false, at: 1 }, d: { pos: 40, done: false, at: 1 } } });
    expect(lessonFraction(c, c.modules[0].lessons[0])).toBe(1);
    expect(lessonFraction(c, c.modules[0].lessons[1])).toBe(0.25);
    expect(lessonFraction(c, c.modules[1].lessons[0])).toBe(0);
    expect(lessonFraction(c, c.modules[1].lessons[1])).toBe(0);
  });
});

describe("nextLesson", () => {
  it("crosses module boundaries and stops at the end", () => {
    expect(nextLesson(course(), "b")?.lesson.id).toBe("c");
    expect(nextLesson(course(), "d")).toBeNull();
    expect(nextLesson(course(), "zzz")).toBeNull();
  });
});

describe("resumeLesson", () => {
  it("starts a fresh course at its first lesson", () => {
    expect(resumeLesson(course())?.lesson.id).toBe("a");
  });

  it("returns to the last lesson while it is unfinished", () => {
    expect(resumeLesson(course({ lastLessonId: "c", progress: { a: done } }))?.lesson.id).toBe("c");
  });

  it("moves on once the last lesson is finished", () => {
    expect(resumeLesson(course({ lastLessonId: "b", progress: { a: done, b: done } }))?.lesson.id).toBe("c");
  });

  it("goes back to an earlier gap when nothing later is open", () => {
    expect(
      resumeLesson(course({ lastLessonId: "d", progress: { a: done, c: done, d: done } }))?.lesson.id,
    ).toBe("b");
  });

  it("stays on the last lesson of a finished course", () => {
    expect(
      resumeLesson(course({ lastLessonId: "d", progress: { a: done, b: done, c: done, d: done } }))?.lesson.id,
    ).toBe("d");
  });

  it("has nothing to resume in an empty course", () => {
    expect(resumeLesson(course({ modules: [] }))).toBeNull();
  });
});

describe("formatClock", () => {
  it("formats seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(372.9)).toBe("6:12");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(formatClock(-5)).toBe("0:00");
  });
});
