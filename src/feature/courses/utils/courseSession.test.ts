import { describe, expect, it } from "vitest";

import { courseReportTitle, sanitizeCourseSession } from "./courseSession";

describe("courseReportTitle", () => {
  it("is the course's own name", () => {
    expect(courseReportTitle({ title: "  Blues Fundamentals " })).toBe("Blues Fundamentals");
    expect(courseReportTitle({ title: "x".repeat(300) })).toHaveLength(120);
  });
});

describe("sanitizeCourseSession", () => {
  const valid = {
    title: "  Blues Fundamentals  ",
    source: "folder",
    lessons: [
      { number: 13, title: "Call and response", done: true },
      { number: 14, title: "The 12-bar shuffle solo", done: false },
    ],
  };

  it("keeps a well-formed payload, trimmed", () => {
    expect(sanitizeCourseSession(valid)).toEqual({
      title: "Blues Fundamentals",
      source: "folder",
      lessons: [
        { number: 13, title: "Call and response", done: true },
        { number: 14, title: "The 12-bar shuffle solo", done: false },
      ],
    });
  });

  it("rejects what isn't a course session", () => {
    expect(sanitizeCourseSession(undefined)).toBeUndefined();
    expect(sanitizeCourseSession("course")).toBeUndefined();
    expect(sanitizeCourseSession({ ...valid, title: "   " })).toBeUndefined();
    expect(sanitizeCourseSession({ ...valid, source: "torrent" })).toBeUndefined();
  });

  it("drops malformed lessons and caps lengths and counts", () => {
    const result = sanitizeCourseSession({
      title: "x".repeat(500),
      source: "youtube",
      lessons: [
        { number: 0, title: "Zero" },
        { number: 1.5, title: "Fraction" },
        { number: 2, title: "" },
        { number: "3", title: "String number" },
        null,
        { number: 4, title: "y".repeat(500), done: "true" },
        ...Array.from({ length: 80 }, (_, i) => ({ number: i + 5, title: `Lesson ${i}`, done: true })),
      ],
    });
    expect(result?.title).toHaveLength(120);
    expect(result?.lessons).toHaveLength(50);
    expect(result?.lessons[0]).toEqual({ number: 4, title: "y".repeat(160), done: false });
  });

  it("accepts a session with no lessons listed", () => {
    expect(sanitizeCourseSession({ title: "Solo", source: "folder" })?.lessons).toEqual([]);
  });
});
