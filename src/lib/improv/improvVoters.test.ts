import type { DocumentSnapshot } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAll: vi.fn() }));

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    collection: () => ({ doc: (id: string) => ({ id }) }),
    getAll: mocks.getAll,
  },
}));

import { readTrackVoters } from "./improvVoters";

const track = (id: string, data: Record<string, unknown>) => {
  const update = vi.fn().mockResolvedValue(undefined);
  const doc = { id, data: () => data, ref: { update } };
  return { doc: doc as unknown as DocumentSnapshot, update };
};

beforeEach(() => {
  mocks.getAll.mockReset();
});

describe("readTrackVoters", () => {
  it("looks up new voters once and keeps them on the track", async () => {
    mocks.getAll.mockResolvedValue([
      { id: "u2", data: () => ({ displayName: "Cookie", avatar: "c.png" }) },
      { id: "gone", data: () => undefined },
    ]);
    const a = track("a", {
      voters: ["u1", "u2"],
      voterProfiles: { u1: { name: "Apoth", avatar: "" } },
    });
    const b = track("b", { voters: ["u2", "gone"] });

    const voters = await readTrackVoters([a.doc, b.doc]);

    expect(mocks.getAll).toHaveBeenCalledTimes(1);
    expect(mocks.getAll.mock.calls[0]).toEqual([{ id: "u2" }, { id: "gone" }]);
    expect(voters.get("a")).toEqual([
      { id: "u1", name: "Apoth", avatar: "" },
      { id: "u2", name: "Cookie", avatar: "c.png" },
    ]);
    expect(voters.get("b")?.[1]).toEqual({
      id: "gone",
      name: "Anonymous",
      avatar: "",
    });
    expect(a.update).toHaveBeenCalledWith({
      "voterProfiles.u2": { name: "Cookie", avatar: "c.png" },
    });
  });

  it("reads nothing when every voter is already known", async () => {
    const a = track("a", {
      voters: ["u1"],
      voterProfiles: { u1: { name: "Apoth", avatar: "" } },
    });

    const voters = await readTrackVoters([a.doc, track("b", {}).doc]);

    expect(mocks.getAll).not.toHaveBeenCalled();
    expect(a.update).not.toHaveBeenCalled();
    expect(voters.get("b")).toEqual([]);
  });

  it("still names the voters when saving them fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.getAll.mockResolvedValue([
      { id: "u1", data: () => ({ displayName: "Apoth" }) },
    ]);
    const a = track("a", { voters: ["u1"] });
    a.update.mockRejectedValue(new Error("not found"));

    const voters = await readTrackVoters([a.doc]);

    expect(voters.get("a")).toEqual([{ id: "u1", name: "Apoth", avatar: "" }]);
  });
});
