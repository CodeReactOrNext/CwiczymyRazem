import { describe, expect, it } from "vitest";

import {
  buildYoutubeCourse,
  groupIntoModules,
  parseIsoDuration,
  parsePlaylistId,
} from "./youtubePlaylist";

const video = (videoId: string, title: string, durationSec = 60) => ({ videoId, title, durationSec });

describe("parsePlaylistId", () => {
  it("reads the id from playlist and watch links", () => {
    expect(parsePlaylistId("https://www.youtube.com/playlist?list=PLabcdefghijklmnop")).toBe(
      "PLabcdefghijklmnop",
    );
    expect(parsePlaylistId("https://youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijklmnop&index=3")).toBe(
      "PLabcdefghijklmnop",
    );
    expect(parsePlaylistId("  PLabcdefghijklmnop  ")).toBe("PLabcdefghijklmnop");
  });

  it("rejects links without a playlist and other sites", () => {
    expect(parsePlaylistId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parsePlaylistId("https://example.com/playlist?list=PLabcdefghijklmnop")).toBeNull();
    expect(parsePlaylistId("blues")).toBeNull();
    expect(parsePlaylistId("")).toBeNull();
  });
});

describe("parseIsoDuration", () => {
  it("converts to seconds", () => {
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT4M")).toBe(240);
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("P0D")).toBe(0);
  });
});

describe("groupIntoModules", () => {
  it("keeps a playlist without module names as one list", () => {
    const modules = groupIntoModules([video("a", "Open chords"), video("b", "Strumming")]);
    expect(modules).toHaveLength(1);
    expect(modules[0].title).toBe("");
    expect(modules[0].lessons.map((lesson) => lesson.id)).toEqual(["y_a", "y_b"]);
    expect(modules[0].lessons[0].videoId).toBe("a");
  });

  it("splits by the module named in the titles", () => {
    const modules = groupIntoModules([
      video("a", "Module 1 - The D chord"),
      video("b", "Module 1 - The A chord"),
      video("c", "Quick tip: thumb position"),
      video("d", "MODULE 2: Strumming"),
      video("e", "Module 2 - First song"),
    ]);
    expect(modules.map((mod) => [mod.title, mod.lessons.length])).toEqual([
      ["Module 1", 3],
      ["Module 2", 2],
    ]);
  });

  it("does not split when every title names the same module", () => {
    const modules = groupIntoModules([video("a", "Grade 1 - One"), video("b", "Grade 1 - Two")]);
    expect(modules).toHaveLength(1);
  });

  it("leaves an unknown duration empty", () => {
    expect(groupIntoModules([video("a", "Live", 0)])[0].lessons[0].durationSec).toBeNull();
  });
});

describe("buildYoutubeCourse", () => {
  it("makes a private course tied to the playlist", () => {
    const course = buildYoutubeCourse(
      { playlistId: "PLabcdefghijklmnop", title: "Beginner", thumbnail: "https://i.ytimg.com/x.jpg", videos: [video("a", "One")] },
      1000,
    );
    expect(course).toMatchObject({
      id: "cy_PLabcdefghijklmnop",
      title: "Beginner",
      source: "youtube",
      cover: "https://i.ytimg.com/x.jpg",
      addedAt: 1000,
      available: true,
    });
  });
});
