import { describe, expect, it } from "vitest";

import { classify, cleanTitle, mapFolder, parseOrder } from "./courseMapping";

const titles = (course) =>
  course.modules.map((mod) => [mod.title, mod.lessons.map((lesson) => lesson.title)]);

describe("classify", () => {
  it("tells lessons, attachments and noise apart", () => {
    expect(classify("a/1. Intro.mp4")).toBe("video");
    expect(classify("a/old.AVI")).toBe("video-external");
    expect(classify("a/track.mp3")).toBe("audio");
    expect(classify("a/solo.gp5")).toBe("tab");
    expect(classify("a/sheet.pdf")).toBe("pdf");
    expect(classify("cover.jpg")).toBe("image");
    expect(classify("a/15. Minor.mp4.part")).toBe("partial");
    expect(classify("a/Thumbs.db")).toBe("junk");
    expect(classify("__MACOSX/a/1.mp4")).toBe("junk");
    expect(classify(".hidden/1.mp4")).toBe("junk");
    expect(classify("a/readme.nfo")).toBe("other");
  });
});

describe("parseOrder", () => {
  it("reads the number in front of a name", () => {
    expect(parseOrder("14. The 12-bar shuffle solo")).toEqual({ order: 14, rest: "The 12-bar shuffle solo" });
    expect(parseOrder("1 - Getting started")).toEqual({ order: 1, rest: "Getting started" });
    expect(parseOrder("Lesson_03_Pentatonic_Box_1")).toEqual({ order: 3, rest: "Pentatonic_Box_1" });
    expect(parseOrder("[02] Intro")).toEqual({ order: 2, rest: "Intro" });
    expect(parseOrder("01-Intro")).toEqual({ order: 1, rest: "Intro" });
    expect(parseOrder("14 Shuffle solo")).toEqual({ order: 14, rest: "Shuffle solo" });
  });

  it("finds no number in a plain name", () => {
    expect(parseOrder("Welcome")).toEqual({ order: null, rest: "Welcome" });
    expect(parseOrder("Blues in 12 bars")).toEqual({ order: null, rest: "Blues in 12 bars" });
  });
});

describe("cleanTitle", () => {
  it("drops tags, underscores and the number", () => {
    expect(cleanTitle("Lesson_03_Pentatonic_Box_1 [1080p]", true)).toBe("Pentatonic Box 1");
    expect(cleanTitle("14. The 12-bar shuffle solo", true)).toBe("The 12-bar shuffle solo");
    expect(cleanTitle("Intro.to.the.blues", true)).toBe("Intro to the blues");
  });

  it("keeps the number when told to, and never returns nothing", () => {
    expect(cleanTitle("12-bar blues", false)).toBe("12-bar blues");
    expect(cleanTitle("07", true)).toBe("07");
  });
});

describe("mapFolder", () => {
  it("maps a course with modules, attachments, materials and a cover", () => {
    const { courses, skipped } = mapFolder("Blues Fundamentals (Udemy)", [
      "cover.jpg",
      "1 - Getting started/1. Welcome.mp4",
      "1 - Getting started/2. Tuning and setup.mp4",
      "1 - Getting started/2. Tuning-chart.pdf",
      "3 - Lead basics/14. The 12-bar shuffle solo.mp4",
      "3 - Lead basics/14 Shuffle solo.gp5",
      "3 - Lead basics/14 Backing 80bpm.mp3",
      "3 - Lead basics/15. Minor vs major.mp4.part",
      "3 - Lead basics/Scale shapes.pdf",
      "Resources/Blues-scale-chart.pdf",
      "Thumbs.db",
    ]);

    expect(courses).toHaveLength(1);
    const [course] = courses;
    expect(course.title).toBe("Blues Fundamentals (Udemy)");
    expect(course.cover).toBe("cover.jpg");
    expect(titles(course)).toEqual([
      ["Getting started", ["Welcome", "Tuning and setup"]],
      ["Lead basics", ["The 12-bar shuffle solo"]],
    ]);

    const tuning = course.modules[0].lessons[1];
    expect(tuning.attachments).toEqual([
      { kind: "pdf", file: "1 - Getting started/2. Tuning-chart.pdf", title: "Tuning-chart" },
    ]);
    const solo = course.modules[1].lessons[0];
    // Listed as: what to read, then what to play along to.
    expect(solo.attachments.map((item) => [item.kind, item.title])).toEqual([
      ["tab", "Shuffle solo"],
      ["audio", "Backing 80bpm"],
    ]);
    expect(course.modules[1].materials.map((item) => item.title)).toEqual(["Scale shapes"]);
    expect(course.materials.map((item) => item.file)).toEqual(["Resources/Blues-scale-chart.pdf"]);
    expect(skipped).toEqual([
      { file: "3 - Lead basics/15. Minor vs major.mp4.part", reason: "partial" },
    ]);
  });

  it("sorts lessons and modules the way numbers read", () => {
    const { courses } = mapFolder("Course", [
      "10 - Outro/1. Bye.mp4",
      "2 - Middle/10. Ten.mp4",
      "2 - Middle/2. Two.mp4",
      "2 - Middle/1. One.mp4",
    ]);
    expect(titles(courses[0])).toEqual([
      ["Middle", ["One", "Two", "Ten"]],
      ["Outro", ["Bye"]],
    ]);
  });

  it("treats a flat folder of videos as one module", () => {
    const { courses } = mapFolder("Licks", ["a.mp4", "b.mp4", "notes.pdf"]);
    expect(courses).toHaveLength(1);
    expect(titles(courses[0])).toEqual([["", ["a", "b"]]]);
    expect(courses[0].modules[0].materials.map((item) => item.title)).toEqual(["notes"]);
  });

  it("skips a wrapper folder with a single child", () => {
    const { courses } = mapFolder("Download", [
      "Fingerstyle/1 - Basics/1. Thumb.mp4",
      "Fingerstyle/2 - Patterns/1. Travis.mp4",
    ]);
    expect(courses).toHaveLength(1);
    expect(titles(courses[0])).toEqual([
      ["Basics", ["Thumb"]],
      ["Patterns", ["Travis"]],
    ]);
  });

  it("splits a folder of courses into several", () => {
    const { courses } = mapFolder("Courses", [
      "Blues/1 - Start/1. Hello.mp4",
      "Blues/2 - Rhythm/1. Shuffle.mp4",
      "Blues/cover.png",
      "Jazz/1. Chords.mp4",
    ]);
    expect(courses.map((course) => course.title)).toEqual(["Blues", "Jazz"]);
    expect(courses[0].cover).toBe("Blues/cover.png");
    expect(titles(courses[1])).toEqual([["", ["Chords"]]]);
  });

  it("keeps a number that is part of the name", () => {
    const { courses } = mapFolder("Songs", ["12-bar blues.mp4", "Minor blues.mp4", "Slow blues.mp4"]);
    expect(courses[0].modules[0].lessons.map((lesson) => lesson.title)).toEqual([
      "12-bar blues",
      "Minor blues",
      "Slow blues",
    ]);
  });

  it("marks videos Chromium cannot play", () => {
    const { courses } = mapFolder("Old", ["1. Intro.mp4", "2. Jam.avi"]);
    expect(courses[0].modules[0].lessons.map((lesson) => lesson.external)).toEqual([false, true]);
  });

  it("makes an audio course when there is no video", () => {
    const { courses } = mapFolder("Ear training", ["01 Intervals.mp3", "02 Triads.mp3", "book.pdf"]);
    expect(titles(courses[0])).toEqual([["", ["Intervals", "Triads"]]]);
  });

  it("returns no course for a folder without lessons", () => {
    expect(mapFolder("Empty", ["notes.pdf", "a.gp5"]).courses).toEqual([]);
  });

  it("makes one lesson of a lick, its slow take and every file named after it", () => {
    const { courses } = mapFolder("20 Licks", [
      "01 Study Guide/Guide.pdf",
      "02 Licks/Lick_01.mp3",
      "02 Licks/Lick_01.mp4",
      "02 Licks/Lick_01_Slow.mp3",
      "02 Licks/Lick_01_Slow.mp4",
      "02 Licks/Lick_01_tab.gp5",
      "02 Licks/Lick_01_tab.pdf",
      "02 Licks/Lick_02.mp4",
      "02 Licks/Lick_02_Slow.mp4",
      "02 Licks/Lick_02_tab.gp5",
      "02 Licks/Lick_10.mp4",
      "02 Licks/Lick_10_tab.gp5",
      "03 Solo/Full_Solo.mp4",
      "03 Solo/Full_Solo_tab.pdf",
      "04 Backings/Lick_Backing_01.mp3",
    ]);
    const [licks, solo] = courses[0].modules;

    expect(licks.title).toBe("Licks");
    expect(licks.lessons.map((lesson) => lesson.title)).toEqual(["Lick 01", "Lick 02", "Lick 10"]);
    expect(licks.materials).toEqual([]);

    const [first, second, tenth] = licks.lessons;
    expect(first.file).toBe("02 Licks/Lick_01.mp4");
    expect(first.variants).toEqual([{ title: "Slow", file: "02 Licks/Lick_01_Slow.mp4", external: false }]);
    expect(first.attachments.map((item) => [item.kind, item.title])).toEqual([
      ["pdf", "Lick 01 tab"],
      ["tab", "Lick 01 tab"],
      ["audio", "Lick 01"],
      ["audio", "Lick 01 Slow"],
    ]);
    expect(second.attachments.map((item) => item.file)).toEqual(["02 Licks/Lick_02_tab.gp5"]);
    // "Lick 1…" must not swallow "Lick 10…".
    expect(tenth.variants).toEqual([]);
    expect(tenth.attachments.map((item) => item.file)).toEqual(["02 Licks/Lick_10_tab.gp5"]);

    expect(solo.lessons[0].attachments.map((item) => item.file)).toEqual(["03 Solo/Full_Solo_tab.pdf"]);
    // A folder of backings is nobody's in particular.
    expect(courses[0].materials.map((item) => item.file)).toEqual([
      "01 Study Guide/Guide.pdf",
      "04 Backings/Lick_Backing_01.mp3",
    ]);
  });

  it("treats a lone second video as a take only when its name says so", () => {
    const takes = mapFolder("A", ["Riff.mp4", "Riff Slow.mp4"]).courses[0].modules[0].lessons;
    expect(takes.map((lesson) => lesson.title)).toEqual(["Riff"]);
    expect(takes[0].variants.map((variant) => variant.title)).toEqual(["Slow"]);

    const lessons = mapFolder("B", ["Intro.mp4", "Intro to scales.mp4"]).courses[0].modules[0].lessons;
    expect(lessons.map((lesson) => lesson.title)).toEqual(["Intro", "Intro to scales"]);
    expect(lessons.every((lesson) => lesson.variants.length === 0)).toBe(true);
  });

  it("accepts a tail that repeats across the folder as a take", () => {
    const { courses } = mapFolder("C", [
      "Song A.mp4",
      "Song A Rhythm part.mp4",
      "Song B.mp4",
      "Song B Rhythm part.mp4",
    ]);
    const lessons = courses[0].modules[0].lessons;
    expect(lessons.map((lesson) => lesson.title)).toEqual(["Song A", "Song B"]);
    expect(lessons[1].variants.map((variant) => variant.title)).toEqual(["Rhythm part"]);
  });

  it("does not attach a file two lessons could claim", () => {
    const { courses } = mapFolder("D", ["Bends up.mp4", "Bends down.mp4", "Bends.pdf"]);
    const [mod] = courses[0].modules;
    expect(mod.lessons.every((lesson) => lesson.attachments.length === 0)).toBe(true);
    expect(mod.materials.map((item) => item.title)).toEqual(["Bends"]);
  });

  it("leaves a file without a clear owner in the module materials", () => {
    const { courses } = mapFolder("Course", ["1. Bends.mp4", "2. Vibrato.mp4", "Jam track.mp3"]);
    const [mod] = courses[0].modules;
    expect(mod.lessons.every((lesson) => lesson.attachments.length === 0)).toBe(true);
    expect(mod.materials.map((item) => item.title)).toEqual(["Jam track"]);
  });
});
