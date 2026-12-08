import { describe, expect, it } from "vitest";

import { canEditPlayAlong, PLAY_ALONG_EDITOR_UIDS } from "./playAlongEditors";

describe("canEditPlayAlong", () => {
  it("lets the owner's listed account in without a role", () => {
    expect(canEditPlayAlong(PLAY_ALONG_EDITOR_UIDS[0])).toBe(true);
    expect(canEditPlayAlong(PLAY_ALONG_EDITOR_UIDS[0], "user")).toBe(true);
  });

  it("lets any admin in", () => {
    expect(canEditPlayAlong("someone-else", "admin")).toBe(true);
  });

  it("keeps everyone else out", () => {
    expect(canEditPlayAlong("someone-else", "master")).toBe(false);
    expect(canEditPlayAlong(null)).toBe(false);
    expect(canEditPlayAlong(undefined, null)).toBe(false);
  });
});
