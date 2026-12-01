import { searchSongsPage } from "feature/songs/services/getSongs";
import { where } from "firebase/firestore";
import { trackedGetDocs } from "utils/firebase/client/firestoreTracking";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({})),
  getCountFromServer: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(() => ({})),
  startAfter: vi.fn(),
  where: vi.fn(),
}));
vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));
vi.mock("utils/firebase/client/firestoreTracking", () => ({ trackedGetDocs: vi.fn() }));

const song = (id: string, title: string, artist: string, extra: Record<string, unknown> = {}) => ({
  id,
  data: () => ({ title, artist, ...extra }),
});

const library = [
  song("1", "Enter Sandman", "Metallica", { popularity: 50, tier: "B", genres: ["metal"] }),
  song("2", "Sad But True", "Metallica", { popularity: 20, tier: "C", genres: ["metal"] }),
  song("3", "Sandman", "America", { popularity: 90, tier: "D", genres: ["rock"] }),
];

describe("searchSongsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(trackedGetDocs).mockResolvedValue({ docs: library } as any);
  });

  it("looks up the longest word and keeps songs with every word, most popular first", async () => {
    const result = await searchSongsPage("sandman metal", 1, 25);

    expect(where).toHaveBeenCalledWith("search_words", "array-contains", "sandman");
    expect(result.songs.map((s) => s.id)).toEqual(["1"]);
  });

  it("sorts, filters by tier and pages", async () => {
    const byPopularity = await searchSongsPage("san", 1, 1);
    expect(byPopularity.songs.map((s) => s.id)).toEqual(["3"]);
    expect(byPopularity.hasMore).toBe(true);

    const tierB = await searchSongsPage("sa", 1, 25, { tierFilters: ["B"] });
    expect(tierB.songs.map((s) => s.id)).toEqual(["1"]);
  });

  it("returns nothing for a query under two letters", async () => {
    expect((await searchSongsPage("a", 1, 25)).songs).toEqual([]);
    expect(trackedGetDocs).not.toHaveBeenCalled();
  });
});
