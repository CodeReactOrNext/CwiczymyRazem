import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { exists: false, createError: null as null | { code: number } };
const create = vi.fn(async () => {
  if (state.createError) throw state.createError;
});

vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    collection: () => ({
      doc: () => ({ get: async () => ({ exists: state.exists }), create }),
    }),
  },
}));
vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));

const { ensureCurrentSeason } = await import("./ensureCurrentSeason");

const NOW = new Date("2026-12-31T23:30:00Z");

describe("ensureCurrentSeason", () => {
  beforeEach(() => {
    create.mockClear();
    state.exists = false;
    state.createError = null;
  });

  it("opens a missing season for the whole UTC month", async () => {
    expect(await ensureCurrentSeason(NOW)).toBe("2026-12");
    expect(create).toHaveBeenCalledWith({
      seasonId: "2026-12",
      startDate: "2026-12-01T00:00:00.000Z",
      endDate: "2026-12-31T00:00:00.000Z",
      isActive: true,
      name: "Season 2026-12",
    });
  });

  it("leaves an existing season alone", async () => {
    state.exists = true;
    expect(await ensureCurrentSeason(NOW)).toBe("2026-12");
    expect(create).not.toHaveBeenCalled();
  });

  it("treats losing the create race as success, but not other errors", async () => {
    state.createError = { code: 6 };
    await expect(ensureCurrentSeason(NOW)).resolves.toBe("2026-12");
    state.createError = { code: 7 };
    await expect(ensureCurrentSeason(NOW)).rejects.toEqual({ code: 7 });
  });
});
