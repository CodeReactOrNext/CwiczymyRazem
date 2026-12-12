import { describe, expect, it } from "vitest";

import { type StartNoteKey, topStartNoteKey } from "./startByNoteStore";

const key = (id: string, priority = 0): StartNoteKey => ({ id, priority, press: () => {} });

describe("topStartNoteKey", () => {
  it("is nobody without keys", () => {
    expect(topStartNoteKey([])).toBeNull();
  });

  it("goes to the higher priority, wherever it came up", () => {
    expect(topStartNoteKey([key("summary", 2), key("bar")])?.id).toBe("summary");
    expect(topStartNoteKey([key("bar"), key("gate", 1)])?.id).toBe("gate");
  });

  it("goes to the latest among equals", () => {
    expect(topStartNoteKey([key("strip"), key("fullscreen")])?.id).toBe("fullscreen");
  });
});
