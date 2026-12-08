import type { ChallengePlayAlongRun } from "feature/challenges/types/challenge.types";
import { describe, expect, it } from "vitest";

import {
  isPlayAlongReady,
  isUltimateGuitarTabUrl,
  judgePlayAlongRun,
  mergePlayAlongRun,
  offsetFromTaps,
  playAlongRunsToCsv,
  rankPlayAlongRuns,
  rescaleDuration,
  validatePlayAlong,
  youtubeIdFromLink,
} from "./playAlong";

const playAlong = { fingerprint: "0123456789abcdef", bpm: 116, durationSec: 200 };
const run = { accuracy: 84.27, runMs: 199_000, fingerprint: "0123456789abcdef", bpm: 116 };

describe("judgePlayAlongRun", () => {
  it("accepts a whole run of the right file at the video's tempo", () => {
    expect(judgePlayAlongRun(run, playAlong)).toBeNull();
  });

  it("rejects another version of the tab", () => {
    expect(judgePlayAlongRun({ ...run, fingerprint: "ffffffffffffffff" }, playAlong)).toBe("fingerprint");
  });

  it("rejects a run played slower than the video", () => {
    expect(judgePlayAlongRun({ ...run, bpm: 87 }, playAlong)).toBe("tempo");
    expect(judgePlayAlongRun({ ...run, bpm: 116.4 }, playAlong)).toBeNull();
  });

  it("rejects a run cut short", () => {
    expect(judgePlayAlongRun({ ...run, runMs: 60_000 }, playAlong)).toBe("too_short");
    expect(judgePlayAlongRun({ ...run, runMs: 180_000 }, playAlong)).toBeNull();
  });

  it("rejects an accuracy that cannot be", () => {
    expect(judgePlayAlongRun({ ...run, accuracy: 140 }, playAlong)).toBe("accuracy");
    expect(judgePlayAlongRun({ ...run, accuracy: Number.NaN }, playAlong)).toBe("accuracy");
  });
});

describe("mergePlayAlongRun", () => {
  const who = { challengeId: "2026-12", songId: "s1", userId: "u1", userName: "Mira", userAvatarUrl: null };

  it("starts a standing on the first run", () => {
    expect(mergePlayAlongRun(null, who, 84.27, 1000)).toEqual({
      ...who, bestAccuracy: 84.3, bestAt: 1000, lastAccuracy: 84.3, lastAt: 1000, runs: 1,
    });
  });

  it("keeps the best and its date when a run is worse", () => {
    const first = mergePlayAlongRun(null, who, 90, 1000);
    expect(mergePlayAlongRun(first, who, 70, 2000)).toMatchObject({
      bestAccuracy: 90, bestAt: 1000, lastAccuracy: 70, lastAt: 2000, runs: 2,
    });
  });

  it("moves the best when a run beats it", () => {
    const first = mergePlayAlongRun(null, who, 70, 1000);
    expect(mergePlayAlongRun(first, who, 91, 2000)).toMatchObject({ bestAccuracy: 91, bestAt: 2000, runs: 2 });
  });
});

describe("rankPlayAlongRuns", () => {
  it("puts the best first and breaks a tie by who got there first", () => {
    const ranked = rankPlayAlongRuns([
      { id: "late", bestAccuracy: 90, bestAt: 3 },
      { id: "top", bestAccuracy: 97, bestAt: 5 },
      { id: "early", bestAccuracy: 90, bestAt: 1 },
    ]);
    expect(ranked.map((entry) => entry.id)).toEqual(["top", "early", "late"]);
  });
});

describe("links", () => {
  it("reads a YouTube id from the usual link shapes", () => {
    expect(youtubeIdFromLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdFromLink("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdFromLink("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdFromLink("https://example.com/watch")).toBeNull();
  });

  it("accepts only Ultimate Guitar tab pages", () => {
    expect(isUltimateGuitarTabUrl("https://tabs.ultimate-guitar.com/tab/ac-dc/highway-to-hell-guitar-pro-81201")).toBe(true);
    expect(isUltimateGuitarTabUrl("https://www.ultimate-guitar.com/tab/ac-dc/highway-to-hell-guitar-pro-81201")).toBe(true);
    expect(isUltimateGuitarTabUrl("http://tabs.ultimate-guitar.com/tab/x")).toBe(false);
    expect(isUltimateGuitarTabUrl("https://songsterr.com/a/wsa/ac-dc-highway-to-hell-tab-s21")).toBe(false);
  });
});

describe("validatePlayAlong", () => {
  const complete = {
    youtubeId: "dQw4w9WgXcQ",
    tabUrl: "https://tabs.ultimate-guitar.com/tab/ac-dc/highway-to-hell-guitar-pro-81201",
    trackIndex: 0,
    trackName: "Lead Guitar",
    fingerprint: "0123456789abcdef",
    barCount: 48,
    offsetMs: 4120,
    bpm: 116,
    durationSec: 208,
  };

  it("accepts a complete play-along", () => {
    expect(validatePlayAlong(complete)).toBeNull();
  });

  it("names the first thing missing", () => {
    expect(validatePlayAlong({ ...complete, youtubeId: "" })).toMatch(/YouTube/);
    expect(validatePlayAlong({ ...complete, fingerprint: undefined })).toMatch(/Guitar Pro/);
    expect(validatePlayAlong({ ...complete, bpm: 0 })).toMatch(/Tempo/);
  });
});

describe("playAlongRunsToCsv", () => {
  it("writes one row per player and song, quoting what needs it", () => {
    const runs: ChallengePlayAlongRun[] = [
      { challengeId: "c", songId: "s1", userId: "u1", userName: "Ola, G.", userAvatarUrl: null, bestAccuracy: 88, lastAccuracy: 80, runs: 2, bestAt: 0, lastAt: 0 },
    ];
    const csv = playAlongRunsToCsv(runs, () => "Highway to Hell");
    expect(csv.split("\n")[0]).toBe("Player,Song,Best %,Last %,Runs,Best at,Last run,User id");
    expect(csv.split("\n")[1]).toBe('"Ola, G.",Highway to Hell,88,80,2,1970-01-01T00:00:00.000Z,1970-01-01T00:00:00.000Z,u1');
  });
});

describe("offsetFromTaps", () => {
  it("averages each tap back to beat 0", () => {
    // 120 BPM: a beat every 500 ms, beat 0 at 2.000 s, taps a little off.
    expect(offsetFromTaps([2.01, 2.49, 3.0, 3.5], 120)).toBe(2000);
  });

  it("needs taps and a tempo", () => {
    expect(offsetFromTaps([], 120)).toBeNull();
    expect(offsetFromTaps([1], 0)).toBeNull();
  });

  it("never goes below the start of the video", () => {
    expect(offsetFromTaps([0.1, 0.3], 60)).toBe(0);
  });
});

describe("rescaleDuration", () => {
  it("shortens the pass as the tempo rises", () => {
    expect(rescaleDuration(120, 100, 200)).toBe(60);
  });

  it("keeps the length without a usable tempo", () => {
    expect(rescaleDuration(120, 0, 200)).toBe(120);
  });
});

describe("isPlayAlongReady", () => {
  const ready = {
    youtubeId: "dQw4w9WgXcQ",
    tabUrl: "https://tabs.ultimate-guitar.com/tab/a/b-guitar-pro-1",
    trackIndex: 0,
    trackName: "Guitar",
    fingerprint: "0123456789abcdef",
    barCount: 10,
    offsetMs: 0,
    bpm: 120,
    durationSec: 20,
    updatedAt: 1,
  };

  it("shows a published play along", () => {
    expect(isPlayAlongReady(ready)).toBe(true);
  });

  it("hides a draft and a missing one", () => {
    expect(isPlayAlongReady({ ...ready, draft: true })).toBe(false);
    expect(isPlayAlongReady(undefined)).toBe(false);
  });
});
