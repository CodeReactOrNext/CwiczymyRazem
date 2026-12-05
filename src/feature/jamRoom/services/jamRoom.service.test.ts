import type * as FirestoreModule from "firebase/firestore";
import { deleteDoc, FieldPath, setDoc, updateDoc } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JamTrack } from "../types/jam.types";
import { forgetJamTrack, saveJamTracks } from "./jamRoom.service";

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof FirestoreModule>()),
  doc: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join("/") })),
  setDoc: vi.fn(() => Promise.resolve()),
  deleteDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
}));

vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));

const track: JamTrack = {
  id: "jt_1",
  name: "Slow blues",
  source: "generate",
  bars: ["A7"],
  done: [3],
  createdAt: 1,
};

beforeEach(() => vi.clearAllMocks());

describe("jam room service", () => {
  it("writes the list without the removed track", async () => {
    await saveJamTracks("u1", [track]);
    expect(setDoc).toHaveBeenCalledWith(
      { path: "users/u1/settings/jamRoom" },
      { tracks: [{ id: "jt_1", name: "Slow blues", source: "generate", bars: ["A7"], done: [3], createdAt: 1 }] },
      { merge: true },
    );
    expect(deleteDoc).not.toHaveBeenCalled();
  });

  it("deletes the document with the last track", async () => {
    await saveJamTracks("u1", []);
    expect(deleteDoc).toHaveBeenCalledWith({ path: "users/u1/settings/jamRoom" });
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("removes the track's last-played stamp, field by field", async () => {
    await forgetJamTrack("u1", "jt_1");
    expect(updateDoc).toHaveBeenCalledWith(
      { path: "users/u1/settings/rotation" },
      new FieldPath("lastPracticed", "exercise", "jam-jt_1"),
      expect.anything(),
    );
  });

  it("removes the track even with no stamp to clean", async () => {
    vi.mocked(updateDoc).mockRejectedValueOnce(new Error("not-found"));
    await expect(forgetJamTrack("u1", "jt_1")).resolves.toBeUndefined();
  });
});
