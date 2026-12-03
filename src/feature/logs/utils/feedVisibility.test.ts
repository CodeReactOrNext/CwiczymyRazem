import type {
  FirebaseLogsCaseOpenInterface,
  FirebaseLogsSongsInterface,
  FirebaseLogsSongsStatuses,
} from "feature/logs/types/logs.type";
import type { AnyFirebaseLog } from "feature/logs/utils/groupConsecutiveLogs";
import { describe, expect, it } from "vitest";

import {
  isFeedSongStatus,
  isFeedWorthyDrop,
  isHiddenFromFeed,
} from "./feedVisibility";

const caseOpen = (itemRarity: string): FirebaseLogsCaseOpenInterface => ({
  type: "case_open",
  uid: "u1",
  userName: "Cookie",
  avatarUrl: null,
  timestamp: "2026-12-03T20:00:00.000Z",
  data: "2026-12-03T20:00:00.000Z",
  caseType: "standard",
  caseName: "Standard Case",
  itemType: "guitar",
  itemName: "Strat",
  itemBrand: "Fender",
  itemRarity,
  itemImageId: 1,
});

const songLog = (status: FirebaseLogsSongsStatuses): FirebaseLogsSongsInterface => ({
  uid: "u1",
  data: "2026-12-03T20:00:00.000Z",
  userName: "Cookie",
  songTitle: "Paranoid",
  songArtist: "Black Sabbath",
  status,
  avatarUrl: undefined,
  timestamp: "2026-12-03T20:00:00.000Z",
});

const session = { uid: "u1", points: 3, exerciseTitle: "Click Hunt" } as AnyFirebaseLog;

describe("isFeedWorthyDrop", () => {
  it("takes Epic and everything rarer", () => {
    for (const rarity of ["Epic", "Legendary", "Mythic", "Custom Shop"]) {
      expect(isFeedWorthyDrop(rarity), rarity).toBe(true);
    }
  });

  it("leaves out everything below Epic", () => {
    for (const rarity of ["Common", "Uncommon", "Rare"]) {
      expect(isFeedWorthyDrop(rarity), rarity).toBe(false);
    }
  });

  it("leaves out a drop it cannot rank", () => {
    expect(isFeedWorthyDrop(null)).toBe(false);
    expect(isFeedWorthyDrop("")).toBe(false);
    expect(isFeedWorthyDrop("Shiny")).toBe(false);
  });
});

describe("isFeedSongStatus", () => {
  it("keeps the song statuses that mean playing", () => {
    expect(isFeedSongStatus("learned")).toBe(true);
    expect(isFeedSongStatus("learning")).toBe(true);
  });

  it("drops list chores", () => {
    expect(isFeedSongStatus("added")).toBe(false);
    expect(isFeedSongStatus("wantToLearn")).toBe(false);
    expect(isFeedSongStatus("difficulty_rate")).toBe(false);
  });
});

describe("isHiddenFromFeed", () => {
  it("hides a case open below Epic and keeps the rest", () => {
    expect(isHiddenFromFeed(caseOpen("Rare"))).toBe(true);
    expect(isHiddenFromFeed(caseOpen("Epic"))).toBe(false);
  });

  it("hides song list chores and keeps a learned song", () => {
    expect(isHiddenFromFeed(songLog("wantToLearn"))).toBe(true);
    expect(isHiddenFromFeed(songLog("learned"))).toBe(false);
  });

  it("hides daily quests and goals being set, not goals reached", () => {
    expect(
      isHiddenFromFeed({ type: "daily_quest_completed", uid: "u1" } as AnyFirebaseLog),
    ).toBe(true);
    expect(
      isHiddenFromFeed({ type: "exercise_goal_created", uid: "u1" } as AnyFirebaseLog),
    ).toBe(true);
    expect(
      isHiddenFromFeed({ type: "exercise_goal_completed", uid: "u1" } as AnyFirebaseLog),
    ).toBe(false);
  });

  it("never hides a practice session", () => {
    expect(isHiddenFromFeed(session)).toBe(false);
  });
});
