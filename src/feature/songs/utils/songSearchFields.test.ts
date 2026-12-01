import {
  buildSearchWords,
  matchesQueryWords,
  nameWords,
  pickLookupWord,
  SEARCH_PREFIX_MAX,
  songMatchKey,
} from "feature/songs/utils/songSearchFields";
import { describe, expect, it } from "vitest";

describe("songMatchKey", () => {
  const base = songMatchKey("Come As You Are", "Nirvana");

  it("treats versions and spellings of one track as the same song", () => {
    expect(songMatchKey("Come As You Are - Live", "Nirvana")).toBe(base);
    expect(songMatchKey("come as you are*", "NIRVANA")).toBe(base);
    expect(songMatchKey("Come As You Are (Remastered 2021)", "Nirvana")).toBe(base);
    expect(songMatchKey("  Come as you are ", "Nirvana feat. Someone")).toBe(base);
  });

  it("ignores accents", () => {
    expect(songMatchKey("Café Del Mar", "Energy 52")).toBe(songMatchKey("Cafe del Mar", "Energy 52"));
  });

  it("keeps different songs and different artists apart", () => {
    expect(songMatchKey("Come As You Are", "Carter Ace")).not.toBe(base);
    expect(songMatchKey("Lithium", "Nirvana")).not.toBe(base);
  });
});

describe("buildSearchWords", () => {
  const words = buildSearchWords("Enter Sandman", "Metallica");

  it("has every word of title and artist with its beginnings", () => {
    expect(words).toEqual(expect.arrayContaining(["en", "ent", "enter", "sa", "sandman", "metallica"]));
  });

  it("skips single letters and folds case and accents", () => {
    expect(words).not.toContain("s");
    expect(buildSearchWords("Café", "Ólafur")).toEqual(expect.arrayContaining(["cafe", "olafur"]));
  });

  it("stores long words whole but their beginnings only up to the cap", () => {
    const long = buildSearchWords("Supercalifragilistic", "X");
    expect(long).toContain("supercalifragilistic");
    expect(long).toContain("supercalifra".slice(0, SEARCH_PREFIX_MAX));
    expect(long).not.toContain("supercalifrag");
  });

  it("keeps words in brackets searchable", () => {
    expect(buildSearchWords("Snow (Hey Oh)", "Red Hot Chili Peppers")).toContain("hey");
  });
});

describe("pickLookupWord", () => {
  it("asks for the longest word, cut to the stored length", () => {
    expect(pickLookupWord(nameWords("orion metallica"))).toBe("metallica");
    expect(pickLookupWord(["supercalifragilistic"])).toBe("supercalifra");
  });

  it("needs at least two letters", () => {
    expect(pickLookupWord(["a"])).toBeNull();
    expect(pickLookupWord([])).toBeNull();
  });
});

describe("matchesQueryWords", () => {
  it("matches words in any order and from the middle of the title", () => {
    expect(matchesQueryWords("Enter Sandman", "Metallica", ["sandman"])).toBe(true);
    expect(matchesQueryWords("Orion", "Metallica", ["orion", "metal"])).toBe(true);
    expect(matchesQueryWords("Come As You Are", "Nirvana", ["nirvana", "come"])).toBe(true);
  });

  it("needs every word", () => {
    expect(matchesQueryWords("Enter Sandman", "Metallica", ["sandman", "nirvana"])).toBe(false);
  });
});

describe("songMatchKey edge cases from the library", () => {
  it("keeps a dash that is part of the name", () => {
    expect(songMatchKey("In Death - Is Death", "Meshuggah")).not.toBe(
      songMatchKey("In Death - Is Life", "Meshuggah")
    );
  });

  it("drops only version notes, in a dash part or in brackets", () => {
    expect(songMatchKey("Everlong - Acoustic Version", "Foo Fighters")).toBe(
      songMatchKey("Everlong", "Foo Fighters")
    );
    expect(songMatchKey("The Trooper - 2015 Remaster", "Iron Maiden")).toBe(
      songMatchKey("The Trooper", "Iron Maiden")
    );
    expect(songMatchKey("Snow (Hey Oh)", "Red Hot Chili Peppers")).not.toBe(
      songMatchKey("Snow", "Red Hot Chili Peppers")
    );
  });

  it("folds apostrophes and dots in names", () => {
    expect(songMatchKey("Patience", "Guns N’ Roses")).toBe(songMatchKey("Patience", "Guns'n Roses"));
    expect(songMatchKey("Rock 'N' Roll Train", "AC/DC")).toBe(songMatchKey("Rock N Roll Train", "AC/DC"));
  });
});

describe("CJK titles", () => {
  it("are searchable from inside a word", () => {
    expect(buildSearchWords("想像のSecurity", "凛として時雨")).toEqual(
      expect.arrayContaining(["時雨", "security"])
    );
    expect(matchesQueryWords("想像のSecurity", "凛として時雨", ["時雨"])).toBe(true);
  });
});
