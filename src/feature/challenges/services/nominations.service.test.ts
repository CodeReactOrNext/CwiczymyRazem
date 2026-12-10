import type { ChallengeNomination } from "feature/challenges/types/challenge.types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  stored: {} as Record<string, unknown>,
  update: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  arrayUnion: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(() => "ref"),
  increment: (by: number) => ({ increment: by }),
  query: vi.fn(),
  runTransaction: (_db: unknown, run: (tx: unknown) => Promise<void>) =>
    run({
      get: async () => ({ exists: () => true, data: () => mocks.stored }),
      update: mocks.update,
    }),
  Timestamp: {},
  where: vi.fn(),
}));
vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));
vi.mock("utils/firebase/client/firestoreTracking", () => ({}));
vi.mock("feature/logger/Logger", () => ({ logger: {} }));

import { toggleNominationVote } from "./nominations.service";

const nomination = (voters: ChallengeNomination["voters"]) =>
  ({ id: "n", voters }) as ChallengeNomination;

beforeEach(() => {
  mocks.update.mockReset();
});

describe("toggleNominationVote", () => {
  it("signs the vote with the player's name and avatar", async () => {
    mocks.stored = { voters: [{ id: "u1", name: "Apoth" }] };
    await toggleNominationVote(nomination([]), "u2", "Cookie", "c.png");
    expect(mocks.update).toHaveBeenCalledWith("ref", {
      voters: [
        { id: "u1", name: "Apoth" },
        { id: "u2", name: "Cookie", avatar: "c.png" },
      ],
      voteCount: { increment: 1 },
    });
  });

  it("takes a vote back after the player changed their name", async () => {
    const voters = [
      { id: "u1", name: "Old name" },
      { id: "u2", name: "Cookie" },
    ];
    mocks.stored = { voters };
    await toggleNominationVote(nomination(voters), "u1", "New name", null);
    expect(mocks.update).toHaveBeenCalledWith("ref", {
      voters: [{ id: "u2", name: "Cookie" }],
      voteCount: { increment: -1 },
    });
  });
});
