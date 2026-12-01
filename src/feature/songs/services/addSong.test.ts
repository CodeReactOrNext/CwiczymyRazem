import {
  addSong,
  createOrGetSong,
  SongAlreadyExistsError,
} from "feature/songs/services/addSong";
import { addDoc, getDocs, where } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  addDoc: vi.fn(),
  collection: vi.fn(() => ({})),
  getDocs: vi.fn(),
  limit: vi.fn(),
  query: vi.fn(() => ({})),
  where: vi.fn((...args: unknown[]) => args),
  Timestamp: { now: vi.fn(() => "now") },
}));

vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));

vi.mock("feature/logs/services/addSongsLog.service", () => ({
  firebaseAddSongsLog: vi.fn(),
}));

const enrichSong = vi.fn(() => Promise.resolve());
vi.mock("feature/songs/services/enrichment.service", () => ({
  enrichSong: (...args: unknown[]) => enrichSong(...(args as [])),
}));

const noSongs = { docs: [] };
const oneSong = {
  docs: [{ id: "existing", data: () => ({ title: "Enter Sandman", artist: "Metallica" }) }],
};

describe("addSong", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("looks for duplicates by the lowercase fields, trimmed", async () => {
    vi.mocked(getDocs).mockResolvedValue(noSongs as any);
    vi.mocked(addDoc).mockResolvedValue({ id: "new" } as any);

    await addSong("  Enter Sandman ", "METALLICA", "u1", undefined, undefined);

    expect(where).toHaveBeenCalledWith("title_lowercase", "==", "enter sandman");
    expect(where).toHaveBeenCalledWith("artist_lowercase", "==", "metallica");
    expect(where).toHaveBeenCalledWith("match_key", "==", "enter sandman|metallica");
    expect(vi.mocked(addDoc).mock.calls[0][1]).toMatchObject({
      title: "Enter Sandman",
      artist: "METALLICA",
      title_lowercase: "enter sandman",
      match_key: "enter sandman|metallica",
      search_words: expect.arrayContaining(["sandman", "metallica"]),
    });
  });

  it("finds a version of the song by match_key when the spelling differs", async () => {
    // The exact-spelling query finds nothing, the match_key one finds the song.
    vi.mocked(getDocs).mockImplementation(async () => {
      const lastWhere = vi.mocked(where).mock.calls.at(-1);
      return (lastWhere?.[0] === "match_key" ? oneSong : noSongs) as any;
    });

    const error = await addSong("Enter Sandman - Remastered", "Metallica", "u1", undefined, undefined).catch(
      (e) => e
    );

    expect(where).toHaveBeenCalledWith("match_key", "==", "enter sandman|metallica");
    expect(error).toBeInstanceOf(SongAlreadyExistsError);
    expect(addDoc).not.toHaveBeenCalled();
  });

  it("throws the library copy when the song already exists", async () => {
    vi.mocked(getDocs).mockResolvedValue(oneSong as any);

    const error = await addSong("enter sandman", "metallica", "u1", undefined, undefined).catch(
      (e) => e
    );

    expect(error).toBeInstanceOf(SongAlreadyExistsError);
    expect(error.message).toBe("song_already_exists");
    expect(error.song).toMatchObject({ id: "existing", title: "Enter Sandman" });
    expect(addDoc).not.toHaveBeenCalled();
  });
});

describe("createOrGetSong", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the existing song instead of failing", async () => {
    vi.mocked(getDocs).mockResolvedValue(oneSong as any);

    const result = await createOrGetSong("Enter Sandman", "Metallica", "u1", undefined);

    expect(result).toMatchObject({ created: false, song: { id: "existing" } });
    expect(enrichSong).not.toHaveBeenCalled();
  });

  it("creates the song with Spotify's cover and starts enrichment", async () => {
    vi.mocked(getDocs).mockResolvedValue(noSongs as any);
    vi.mocked(addDoc).mockResolvedValue({ id: "new" } as any);

    const result = await createOrGetSong("Orion", "Metallica", "u1", undefined, {
      coverUrl: "cover.jpg",
      spotifyId: "sp1",
    });

    expect(result).toMatchObject({
      created: true,
      song: { id: "new", title: "Orion", coverUrl: "cover.jpg", spotifyId: "sp1" },
    });
    expect(enrichSong).toHaveBeenCalledWith("new", "Metallica", "Orion");
  });
});
