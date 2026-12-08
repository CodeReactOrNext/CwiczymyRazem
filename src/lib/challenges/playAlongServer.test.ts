import { describe, expect, it, vi } from "vitest";

vi.mock("utils/firebase/api/firebase.config", () => ({ firestore: {} }));

import { preparePlayAlong } from "./playAlongServer";

const posted = {
  youtubeId: "jNMFpq55Q08",
  tabUrl:
    " https://tabs.ultimate-guitar.com/tab/incubus/drive-guitar-pro-221684 ",
  trackIndex: 0,
  trackName: "Acoustic Gtr.",
  fingerprint: "eb47fb38178574c6",
  barCount: 87,
  offsetMs: 1200,
  bpm: 90,
  durationSec: 232,
};

describe("preparePlayAlong", () => {
  it("keeps the known fields only, with the link trimmed", () => {
    const result = preparePlayAlong(
      { ...posted, role: "admin" },
      { draft: false },
    );
    if ("error" in result) throw new Error(result.error);
    expect(result.playAlong).toMatchObject({
      ...posted,
      tabUrl: posted.tabUrl.trim(),
    });
    expect(result.playAlong).not.toHaveProperty("role");
    expect(result.playAlong).not.toHaveProperty("draft");
    expect(result.playAlong.updatedAt).toEqual(expect.any(Number));
  });

  it("leaves out fields that are undefined, which Firestore refuses", () => {
    const result = preparePlayAlong(
      { ...posted, tempoAnchors: undefined },
      { draft: false },
    );
    if ("error" in result) throw new Error(result.error);
    expect(Object.keys(result.playAlong)).not.toContain("tempoAnchors");
  });

  it("drops an empty sync and keeps a usable one", () => {
    const empty = preparePlayAlong(
      { ...posted, tempoAnchors: [] },
      { draft: false },
    );
    if ("error" in empty) throw new Error(empty.error);
    expect(empty.playAlong).not.toHaveProperty("tempoAnchors");

    const synced = preparePlayAlong(
      { ...posted, tempoAnchors: [{ beat: "4", sec: 3 }] },
      { draft: false },
    );
    if ("error" in synced) throw new Error(synced.error);
    expect(synced.playAlong.tempoAnchors).toEqual([{ beat: 4, sec: 3 }]);
  });

  it("marks a draft only when asked", () => {
    const result = preparePlayAlong(posted, { draft: true });
    if ("error" in result) throw new Error(result.error);
    expect(result.playAlong.draft).toBe(true);
  });

  it("says what is wrong with a broken play along", () => {
    expect(
      preparePlayAlong(
        { ...posted, tabUrl: "https://example.com/tab" },
        { draft: false },
      ),
    ).toEqual({
      error: "Ultimate Guitar link is missing or invalid",
    });
    expect(
      preparePlayAlong(
        { ...posted, tempoAnchors: [{ beat: -1, sec: 2 }] },
        { draft: false },
      ),
    ).toEqual({
      error: "The sync from the tool is broken",
    });
    expect(preparePlayAlong(null, { draft: false })).toHaveProperty("error");
  });
});
