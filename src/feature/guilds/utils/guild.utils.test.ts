import { describe, expect, it } from "vitest";

import {
  checkGuildName,
  checkGuildTag,
  founderFirst,
  GUILD_NAME_MAX,
  GUILD_TAG_MAX,
  guildSlug,
  normaliseTag,
  openSeats,
  rankGuilds,
} from "./guild.utils";

describe("guildSlug", () => {
  it("is the same for names nobody could tell apart", () => {
    expect(guildSlug("Riff Raiders")).toBe("riff-raiders");
    expect(guildSlug("  riff   raiders  ")).toBe("riff-raiders");
    expect(guildSlug("RIFF RAIDERS")).toBe("riff-raiders");
  });

  it("folds accents, so two spellings cannot both be taken", () => {
    expect(guildSlug("Głośni")).toBe(guildSlug("Glosni"));
    expect(guildSlug("Żółte Gitary")).toBe("zolte-gitary");
  });

  it("drops punctuation without leaving stray dashes", () => {
    expect(guildSlug("The Riff — Raiders!")).toBe("the-riff-raiders");
    expect(guildSlug("...Slash...")).toBe("slash");
  });

  it("returns nothing for a name with no letters at all", () => {
    expect(guildSlug("!!!")).toBe("");
    expect(guildSlug("   ")).toBe("");
  });
});

describe("normaliseTag", () => {
  it("stores tags one way", () => {
    expect(normaliseTag("rif")).toBe("RIF");
    expect(normaliseTag(" r i f ")).toBe("RIF");
    expect(normaliseTag("r-i-f!")).toBe("RIF");
  });
});

describe("checkGuildName", () => {
  it("accepts an ordinary name", () => {
    expect(checkGuildName("Riff Raiders")).toBeNull();
  });

  it("rejects one too short or too long", () => {
    expect(checkGuildName("ab")).toBe("too-short");
    expect(checkGuildName("  a  ")).toBe("too-short");
    expect(checkGuildName("x".repeat(GUILD_NAME_MAX + 1))).toBe("too-long");
  });

  it("rejects a name that would slug down to nothing", () => {
    // It would otherwise be stored under an empty document id.
    expect(checkGuildName("!!!!")).toBe("no-letters");
  });
});

describe("checkGuildTag", () => {
  it("accepts a short tag", () => {
    expect(checkGuildTag("RIF")).toBeNull();
    expect(checkGuildTag("r1")).toBeNull();
  });

  it("measures the tag after stripping what it will not keep", () => {
    // "r-!" normalises to "R", which is below the floor.
    expect(checkGuildTag("r-!")).toBe("too-short");
    expect(checkGuildTag("A".repeat(GUILD_TAG_MAX + 1))).toBe("too-long");
  });
});

describe("rankGuilds", () => {
  const guild = (
    id: string,
    level: number,
    memberCount: number,
    createdAt: string,
  ) => ({ id, level, memberCount, createdAt });

  it("puts the highest level first", () => {
    const ranked = rankGuilds([
      guild("low", 2, 18, "2026-01-01"),
      guild("high", 9, 3, "2026-05-01"),
    ]);
    expect(ranked.map((g) => g.id)).toEqual(["high", "low"]);
  });

  it("breaks a level tie on members, then on who was founded first", () => {
    const ranked = rankGuilds([
      guild("young", 4, 5, "2026-06-01"),
      guild("full", 4, 9, "2026-07-01"),
      guild("old", 4, 5, "2026-02-01"),
    ]);
    expect(ranked.map((g) => g.id)).toEqual(["full", "old", "young"]);
  });
});

describe("openSeats", () => {
  it("counts the seats still empty", () => {
    expect(openSeats({ memberCount: 14, memberLimit: 24 })).toEqual({
      free: 10,
      state: "plenty",
    });
  });

  it("says when only one or two are left", () => {
    expect(openSeats({ memberCount: 8, memberLimit: 9 }).state).toBe("few");
    expect(openSeats({ memberCount: 4, memberLimit: 6 }).state).toBe("few");
    expect(openSeats({ memberCount: 3, memberLimit: 6 }).state).toBe("plenty");
  });

  it("never goes below zero, even if a guild is over its limit", () => {
    expect(openSeats({ memberCount: 9, memberLimit: 9 })).toEqual({
      free: 0,
      state: "none",
    });
    expect(openSeats({ memberCount: 10, memberLimit: 9 }).free).toBe(0);
  });
});

describe("founderFirst", () => {
  const ann = { uid: "ann" };
  const bob = { uid: "bob" };
  const cat = { uid: "cat" };

  it("moves the founder to the front and keeps everyone else in order", () => {
    expect(founderFirst([ann, bob, cat], "cat")).toEqual([cat, ann, bob]);
  });

  it("leaves a roster alone when the founder is already first", () => {
    expect(founderFirst([ann, bob], "ann")).toEqual([ann, bob]);
  });

  it("leaves a roster alone when the founder is not on it", () => {
    const roster = [ann, bob];
    expect(founderFirst(roster, "zed")).toBe(roster);
  });
});
