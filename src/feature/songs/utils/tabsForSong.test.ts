import { describe, expect, it } from "vitest";

import { sortTabsForSong, tabMatchesSong } from "./tabsForSong";

describe("tabMatchesSong", () => {
  it("finds the title whatever the file name's case and separators", () => {
    expect(tabMatchesSong("The Animals - House_Of_The-Rising.Sun.gp5", "House of the rising sun")).toBe(true);
  });

  it("ignores apostrophes and brackets in the title", () => {
    expect(tabMatchesSong("gnr sweet child o mine (lead).gp", "Sweet Child O' Mine")).toBe(true);
  });

  it("does not match another song", () => {
    expect(tabMatchesSong("Metallica - Enter Sandman.gp", "House of the rising sun")).toBe(false);
  });

  it("never matches an empty title", () => {
    expect(tabMatchesSong("anything.gp", "  ")).toBe(false);
  });
});

describe("sortTabsForSong", () => {
  it("puts the song's tabs first and keeps the rest in order", () => {
    const files = [
      { name: "Metallica - Enter Sandman.gp" },
      { name: "Nirvana - Come As You Are.gp5" },
      { name: "The Animals - House Of The Rising Sun.gp5" },
    ];

    expect(sortTabsForSong(files, "House of the rising sun").map((file) => file.name)).toEqual([
      "The Animals - House Of The Rising Sun.gp5",
      "Metallica - Enter Sandman.gp",
      "Nirvana - Come As You Are.gp5",
    ]);
  });
});
