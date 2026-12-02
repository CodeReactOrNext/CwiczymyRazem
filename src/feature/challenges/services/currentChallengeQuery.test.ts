import { QueryClient } from "@tanstack/react-query";
import type { Challenge } from "feature/challenges/types/challenge.types";
import { currentChallengeId } from "feature/challenges/utils/challengeMonth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getChallenge = vi.fn();
const ensureCurrentChallenge = vi.fn();

vi.mock("feature/challenges/services/challenges.service", () => ({
  getChallenge: (...args: unknown[]) => getChallenge(...args),
  ensureCurrentChallenge: () => ensureCurrentChallenge(),
  invalidateChallengeCaches: vi.fn(),
}));

const { includesChallengeSong, playedChallengeSong } = await import(
  "./currentChallengeQuery"
);

const board = (...songIds: string[]) =>
  ({ id: currentChallengeId(), songs: songIds.map((songId) => ({ songId })) }) as unknown as Challenge;

describe("includesChallengeSong", () => {
  it("matches any of the practiced songs against the board", () => {
    expect(includesChallengeSong(board("s1", "s2"), ["s3", "s2"])).toBe(true);
    expect(includesChallengeSong(board("s1", "s2"), ["s3"])).toBe(false);
    expect(includesChallengeSong(null, ["s1"])).toBe(false);
  });
});

describe("playedChallengeSong", () => {
  beforeEach(() => {
    getChallenge.mockReset();
    ensureCurrentChallenge.mockReset();
  });

  it("reads the board when this visit hasn't loaded it", async () => {
    getChallenge.mockResolvedValue(board("s1"));
    expect(await playedChallengeSong(new QueryClient(), ["s1"])).toBe(true);
    expect(getChallenge).toHaveBeenCalledTimes(1);
  });

  it("uses the cached board without a read", async () => {
    const client = new QueryClient();
    client.setQueryData(["challenge", currentChallengeId()], board("s1"));
    expect(await playedChallengeSong(client, ["s1"])).toBe(true);
    expect(await playedChallengeSong(client, ["s9"])).toBe(false);
    expect(getChallenge).not.toHaveBeenCalled();
  });

  it("doesn't read anything for a session without songs", async () => {
    expect(await playedChallengeSong(new QueryClient(), [])).toBe(false);
    expect(getChallenge).not.toHaveBeenCalled();
  });

  it("counts nothing when the board can't be read", async () => {
    getChallenge.mockRejectedValue(new Error("offline"));
    expect(await playedChallengeSong(new QueryClient(), ["s1"])).toBe(false);
  });
});
