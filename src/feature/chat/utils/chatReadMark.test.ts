// @vitest-environment jsdom

import type { ChatMessageType } from "feature/chat/types/chat.types";
import {
  CHAT_MARK_READ_EVENT,
  chatLastReadKey,
  firstUnreadId,
  markChatRead,
  readChatLastRead,
  unreadReachesPastLoaded,
} from "feature/chat/utils/chatReadMark";
import { afterEach, describe, expect, it, vi } from "vitest";

const msg = (
  id: string,
  userId: string,
  time: number | null,
): ChatMessageType => ({
  id,
  userId,
  username: userId,
  message: id,
  timestamp: (time === null ? null : new Date(time)) as unknown as Date,
});

describe("firstUnreadId", () => {
  const room = [
    msg("a", "ann", 100),
    msg("b", "me", 200),
    msg("c", "bob", 300),
    msg("d", "ann", 400),
  ];

  it("finds the first message from somebody else after the last read", () => {
    expect(firstUnreadId(room, 150, 1000, "me")).toBe("c");
  });

  it("has no line on a first visit or when everything was read", () => {
    expect(firstUnreadId(room, null, 1000, "me")).toBeNull();
    expect(firstUnreadId(room, 400, 1000, "me")).toBeNull();
  });

  it("ignores what arrived after walking in and writes still on their way up", () => {
    expect(firstUnreadId(room, 350, 399, "me")).toBeNull();
    expect(firstUnreadId([msg("p", "ann", null)], 0, 1000, "me")).toBeNull();
  });
});

describe("unreadReachesPastLoaded", () => {
  it("is true only when even the oldest loaded message is unread", () => {
    const room = [msg("a", "ann", 100), msg("b", "bob", 200)];
    expect(unreadReachesPastLoaded(room, 50)).toBe(true);
    expect(unreadReachesPastLoaded(room, 150)).toBe(false);
    expect(unreadReachesPastLoaded(room, null)).toBe(false);
    expect(unreadReachesPastLoaded([], 50)).toBe(false);
  });
});

describe("markChatRead / readChatLastRead", () => {
  afterEach(() => localStorage.clear());

  it("stores the time per room and tells the badges", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_MARK_READ_EVENT, listener);

    markChatRead("chats", "me", 1234);

    expect(localStorage.getItem(chatLastReadKey("chats", "me"))).toBe("1234");
    expect(readChatLastRead("chats", "me")).toBe(1234);
    expect(readChatLastRead("guilds/g1/chat", "me")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({
      collectionName: "chats",
      userId: "me",
      time: 1234,
    });

    window.removeEventListener(CHAT_MARK_READ_EVENT, listener);
  });
});
