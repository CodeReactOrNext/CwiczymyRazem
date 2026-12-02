import type { ChatMessageType } from "feature/chat/types/chat.types";

/**
 * When a player last read a room, kept per browser in localStorage. The badge
 * counts what came after it; the room draws its "New" line at it.
 */
export const chatLastReadKey = (chatPath: string, userId: string) =>
  `${chatPath}_lastRead_${userId}`;

/** The event every unread badge listens to, so one room read clears them all. */
export const CHAT_MARK_READ_EVENT = "unreadMessagesMarkAsRead";

export const readChatLastRead = (
  chatPath: string,
  userId: string | null,
): number | null => {
  if (!userId) return null;
  try {
    const stored = localStorage.getItem(chatLastReadKey(chatPath, userId));
    const time = stored ? Number.parseInt(stored, 10) : NaN;
    return Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
};

export const markChatRead = (
  chatPath: string,
  userId: string | null,
  time: number = Date.now(),
) => {
  if (!userId) return;
  try {
    localStorage.setItem(chatLastReadKey(chatPath, userId), time.toString());
  } catch {
    // Storage off (private window): the badge still clears for this page.
  }
  window.dispatchEvent(
    new CustomEvent(CHAT_MARK_READ_EVENT, {
      detail: { collectionName: chatPath, userId, time },
    }),
  );
};

/** The server time of a message, or null while it is still on its way up. */
const sentAtMs = (message: ChatMessageType): number | null => {
  const timestamp = message.timestamp as unknown;
  if (timestamp instanceof Date) return timestamp.getTime();
  if (
    timestamp &&
    typeof (timestamp as { toDate?: unknown }).toDate === "function"
  ) {
    return (timestamp as { toDate: () => Date }).toDate().getTime();
  }
  return null;
};

/**
 * The first message somebody else sent after the player last read the room,
 * and before they walked in — what arrives while they are in it is not "new"
 * in the Discord sense, it is just the conversation. Null when there is no
 * read time yet (a first visit) or nothing waiting.
 */
export const firstUnreadId = (
  messages: ChatMessageType[],
  lastReadAt: number | null,
  enteredAt: number,
  viewerId: string | null,
): string | null => {
  if (lastReadAt === null) return null;
  for (const message of messages) {
    const sentAt = sentAtMs(message);
    if (sentAt === null || sentAt > enteredAt) continue;
    if (sentAt <= lastReadAt) continue;
    if (message.userId === viewerId) continue;
    return message.id ?? null;
  }
  return null;
};

/** The oldest message loaded came after the last read: the first unread one may be further up. */
export const unreadReachesPastLoaded = (
  messages: ChatMessageType[],
  lastReadAt: number | null,
): boolean => {
  if (lastReadAt === null || messages.length === 0) return false;
  const oldest = sentAtMs(messages[0]);
  return oldest !== null && oldest > lastReadAt;
};
