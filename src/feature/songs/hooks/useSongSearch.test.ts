import { parseTypedSong } from "feature/songs/hooks/useSongSearch";
import { describe, expect, it } from "vitest";

describe("parseTypedSong", () => {
  it("splits Artist - Title on any dash", () => {
    expect(parseTypedSong("Metallica - Orion")).toEqual({ artist: "Metallica", title: "Orion" });
    expect(parseTypedSong("Wolf Alice – Bros")).toEqual({ artist: "Wolf Alice", title: "Bros" });
    expect(parseTypedSong("AC/DC — T.N.T.")).toEqual({ artist: "AC/DC", title: "T.N.T." });
  });

  it("keeps a hyphen inside a word as part of the name", () => {
    expect(parseTypedSong("Jay-Z - 99 Problems")).toEqual({ artist: "Jay-Z", title: "99 Problems" });
    expect(parseTypedSong("Jay-Z")).toBeNull();
  });

  it("needs both parts", () => {
    expect(parseTypedSong("metallica orion")).toBeNull();
    expect(parseTypedSong("Metallica - ")).toBeNull();
  });
});
