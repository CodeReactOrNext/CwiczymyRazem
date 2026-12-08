import type {
  ChallengePlayAlongRun,
  ChallengeSubmission,
} from "feature/challenges/types/challenge.types";
import { describe, expect, it } from "vitest";

import { rankByPlayAlong, rankByRecordings } from "./challengeStandings";

const songs = [{ songId: "a" }, { songId: "b" }, { songId: "c" }];

const recording = (
  userId: string,
  songId: string,
  at: number | null,
  extra: Partial<ChallengeSubmission> = {},
) =>
  ({
    id: `${userId}-${songId}`,
    userId,
    userName: userId,
    songId,
    createdAt: at === null ? null : { toMillis: () => at },
    ...extra,
  }) as unknown as ChallengeSubmission;

const run = (userId: string, songId: string, bestAccuracy: number, bestAt: number) =>
  ({
    userId,
    userName: userId,
    userAvatarUrl: null,
    songId,
    bestAccuracy,
    bestAt,
  }) as ChallengePlayAlongRun;

const ids = (standings: { userId: string }[]) => standings.map((entry) => entry.userId);

describe("rankByRecordings", () => {
  it("puts whoever recorded more songs first", () => {
    const standings = rankByRecordings(
      [recording("one", "a", 1), recording("two", "a", 5), recording("two", "b", 6)],
      songs,
    );
    expect(ids(standings)).toEqual(["two", "one"]);
    expect([...standings[0].recordings.keys()]).toEqual(["a", "b"]);
  });

  it("breaks a tie by who reached that number first", () => {
    const standings = rankByRecordings(
      [
        recording("late", "a", 1),
        recording("late", "b", 9),
        recording("early", "a", 3),
        recording("early", "b", 4),
      ],
      songs,
    );
    expect(ids(standings)).toEqual(["early", "late"]);
  });

  it("treats a recording without its timestamp yet as the newest", () => {
    expect(
      ids(rankByRecordings([recording("now", "a", null), recording("before", "a", 100)], songs)),
    ).toEqual(["before", "now"]);
  });

  it("leaves out songs that are not on the board", () => {
    expect(rankByRecordings([recording("one", "gone", 1)], songs)).toEqual([]);
  });

  it("shows the name from the player's newest recording", () => {
    const [player] = rankByRecordings(
      [
        recording("u", "b", 9, { userName: "New name", userAvatarUrl: "new.png" }),
        recording("u", "a", 1, { userName: "Old name" }),
      ],
      songs,
    );
    expect(player).toMatchObject({ userName: "New name", userAvatarUrl: "new.png" });
  });
});

describe("rankByPlayAlong", () => {
  it("adds up the best runs, so more songs played beats one clean run", () => {
    expect(
      ids(rankByPlayAlong([run("one", "a", 99, 1), run("two", "a", 80, 2), run("two", "b", 70, 3)], songs)),
    ).toEqual(["two", "one"]);
  });

  it("puts the cleaner player first over the same songs", () => {
    expect(ids(rankByPlayAlong([run("x", "a", 91.2, 1), run("y", "a", 91.3, 2)], songs))).toEqual(["y", "x"]);
  });

  it("breaks an equal total by who got there first", () => {
    // 0.1 + 0.2 style totals: equal on paper, not as floats.
    const standings = rankByPlayAlong(
      [
        run("late", "a", 80.1, 1),
        run("late", "b", 80.2, 9),
        run("early", "a", 80.3, 2),
        run("early", "b", 80, 3),
      ],
      songs,
    );
    expect(ids(standings)).toEqual(["early", "late"]);
  });
});
