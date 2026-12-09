import { getDoc } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getUserDisplayName } from "./userUtils";

vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({})),
  getDoc: vi.fn(),
}));

describe("getUserDisplayName", () => {
  beforeEach(() => {
    vi.mocked(getDoc).mockReset();
  });

  it("uses the name the log already carries, without reading Firestore", async () => {
    expect(await getUserDisplayName("u1", "Ola")).toBe("Ola");
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("falls back to the uid when the read is refused", async () => {
    vi.mocked(getDoc).mockImplementation(async () => {
      throw new Error("permission-denied");
    });
    expect(await getUserDisplayName("u1")).toBe("u1");
  });

  it("reads the player's name when the log has none", async () => {
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({ displayName: "Ola" }),
    } as never);
    expect(await getUserDisplayName("u1", null)).toBe("Ola");
  });
});
