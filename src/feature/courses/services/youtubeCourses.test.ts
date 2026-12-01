// @vitest-environment jsdom
import type { Course } from "feature/courses/types/course.types";
import { buildYoutubeCourse } from "feature/courses/utils/youtubePlaylist";
import { beforeEach, describe, expect, it } from "vitest";

import {
  getYoutubeCourse,
  listYoutubeCourses,
  removeYoutubeCourse,
  saveYoutubeCourse,
  saveYoutubeProgress,
  updateYoutubeCourse,
} from "./youtubeCourses";

const playlist = (titles: string[]) => ({
  playlistId: "PLabcdefghijklmnop",
  title: "Beginner",
  thumbnail: "https://i.ytimg.com/a.jpg",
  videos: titles.map((title, index) => ({ videoId: `video${index}`, title, durationSec: 60 })),
});

const add = (titles = ["One", "Two"]): Course => saveYoutubeCourse(buildYoutubeCourse(playlist(titles), 1000));

beforeEach(() => {
  window.localStorage.clear();
});

describe("youtubeCourses", () => {
  it("starts empty and survives broken storage", () => {
    expect(listYoutubeCourses()).toEqual([]);
    window.localStorage.setItem("rq_courses_youtube_v1", "{not json");
    expect(listYoutubeCourses()).toEqual([]);
  });

  it("saves a course and reads it back", () => {
    const course = add();
    expect(listYoutubeCourses().map((item) => item.id)).toEqual([course.id]);
    expect(getYoutubeCourse(course.id)?.title).toBe("Beginner");
    expect(getYoutubeCourse("cy_missing")).toBeNull();
  });

  it("saves progress, the last lesson and practice time", () => {
    const course = add();
    saveYoutubeProgress(course.id, "y_video0", { pos: 30, addMs: 5000 });
    const updated = saveYoutubeProgress(course.id, "y_video1", { done: true, addMs: 2000 });

    expect(updated?.progress.y_video0).toMatchObject({ pos: 30, done: false });
    expect(updated?.progress.y_video1).toMatchObject({ pos: 0, done: true });
    expect(updated?.lastLessonId).toBe("y_video1");
    expect(updated?.practicedMs).toBe(7000);
    expect(saveYoutubeProgress(course.id, "y_unknown", { pos: 1 })).toBeNull();
  });

  it("adding the same playlist again refreshes its lessons and keeps the rest", () => {
    const course = add();
    saveYoutubeProgress(course.id, "y_video0", { pos: 12, done: true });
    updateYoutubeCourse(course.id, { title: "My name for it", category: "theory" });

    const again = add(["One", "Two", "Three"]);
    expect(listYoutubeCourses()).toHaveLength(1);
    expect(again.modules[0].lessons).toHaveLength(3);
    expect(again.progress.y_video0).toMatchObject({ pos: 12, done: true });
    expect(again).toMatchObject({ title: "My name for it", category: "theory" });
  });

  it("updates only what it is given and keeps a blank title out", () => {
    const course = add();
    expect(updateYoutubeCourse(course.id, { title: "   " })?.title).toBe("Beginner");
    expect(updateYoutubeCourse(course.id, { category: "hearing" })).toMatchObject({
      title: "Beginner",
      category: "hearing",
    });
  });

  it("removes a course", () => {
    const course = add();
    removeYoutubeCourse(course.id);
    expect(listYoutubeCourses()).toEqual([]);
  });
});
