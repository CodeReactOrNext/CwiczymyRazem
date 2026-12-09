import { describe, expect, it, vi } from "vitest";

const userSongs: { id: string; data: Record<string, unknown> }[] = [];
const catalogue = new Set<string>();
const getAll = vi.fn(async (...args: unknown[]) =>
  (args.filter((arg) => (arg as { id?: string }).id) as { id: string }[]).map(
    (ref) => ({ id: ref.id, exists: catalogue.has(ref.id) }),
  ),
);

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    collection: (name: string) => ({
      doc: (id: string) =>
        name === "songs"
          ? { id }
          : {
              collection: () => ({
                get: async () => ({
                  docs: userSongs.map((entry) => ({
                    id: entry.id,
                    data: () => entry.data,
                  })),
                }),
              }),
            },
    }),
    getAll,
  },
}));
vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));

const { bucketUserSongs, getUserSongListsAdmin } =
  await import("./userSongLists");

describe("bucketUserSongs", () => {
  it("sorts songs into their lists and drops ones the catalogue lost", () => {
    expect(
      bucketUserSongs(
        [
          { id: "a", status: "learned" },
          { id: "b", status: "learning" },
          { id: "c", status: "wantToLearn" },
          { id: "gone", status: "learned" },
          { id: "d", status: "archived" },
        ],
        new Set(["a", "b", "c", "d"]),
      ),
    ).toEqual({ learned: ["a"], learning: ["b"], wantToLearn: ["c"] });
  });
});

describe("getUserSongListsAdmin", () => {
  it("reads the lists on the Admin SDK, keyed by songId or the doc id", async () => {
    userSongs.push(
      { id: "doc-1", data: { songId: "s1", status: "learned" } },
      { id: "s2", data: { status: "learning" } },
      { id: "doc-3", data: { songId: "deleted", status: "learned" } },
    );
    catalogue.add("s1").add("s2");

    expect(await getUserSongListsAdmin("u1")).toEqual({
      learned: ["s1"],
      learning: ["s2"],
      wantToLearn: [],
    });
    expect(getAll).toHaveBeenCalledTimes(1);
  });

  it("skips the catalogue read for a player with no songs", async () => {
    userSongs.length = 0;
    getAll.mockClear();
    expect(await getUserSongListsAdmin("u2")).toEqual({
      learned: [],
      learning: [],
      wantToLearn: [],
    });
    expect(getAll).not.toHaveBeenCalled();
  });
});
