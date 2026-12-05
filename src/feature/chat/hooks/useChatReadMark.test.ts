// @vitest-environment jsdom

import {
  markChatRead,
  startChatReads,
  stopChatReads,
  useChatReadStore,
} from "feature/chat/hooks/useChatReadMark";
import type { ChatReadMarks } from "feature/chat/services/chatReadService";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  onMarks: null as ((marks: ChatReadMarks) => void) | null,
  save: vi.fn(() => Promise.resolve()),
}));

vi.mock("feature/chat/services/chatReadService", () => ({
  subscribeChatReads: (
    _uid: string,
    onMarks: (marks: ChatReadMarks) => void,
  ) => {
    service.onMarks = onMarks;
    return () => {
      service.onMarks = null;
    };
  },
  saveChatReads: service.save,
}));

describe("chat read marks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    service.save.mockClear();
  });

  afterEach(() => {
    stopChatReads();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("is ready once the profile answers, and takes its marks", () => {
    startChatReads("me");
    expect(useChatReadStore.getState().ready).toBe(false);

    service.onMarks?.({ chats: 500 });

    expect(useChatReadStore.getState()).toMatchObject({
      ready: true,
      marks: { chats: 500 },
    });
  });

  it("opens on what it has when the profile doesn't answer", () => {
    startChatReads("me");
    vi.advanceTimersByTime(2_000);
    expect(useChatReadStore.getState().ready).toBe(true);
  });

  it("only moves a mark forward, from here or from another device", () => {
    startChatReads("me");
    service.onMarks?.({});

    markChatRead("chats", "me", 300);
    markChatRead("chats", "me", 200);
    service.onMarks?.({ chats: 100 });

    expect(useChatReadStore.getState().marks.chats).toBe(300);
    expect(localStorage.getItem("chats_lastRead_me")).toBe("300");
  });

  it("saves the newest marks in one write a moment later", () => {
    startChatReads("me");
    service.onMarks?.({});

    markChatRead("chats", "me", 100);
    markChatRead("chats", "me", 200);
    markChatRead("guilds/g1/chat", "me", 50);
    expect(service.save).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2_000);

    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.save).toHaveBeenCalledWith("me", {
      chats: 200,
      "guilds:g1:chat": 50,
    });
  });

  it("ignores marks for somebody who isn't signed in here", () => {
    startChatReads("me");
    markChatRead("chats", "someone-else", 100);
    expect(useChatReadStore.getState().marks.chats).toBeUndefined();
  });
});
