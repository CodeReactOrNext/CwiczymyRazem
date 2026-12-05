import type { ChatMessageType } from "feature/chat/types/chat.types";

/**
 * How far a player has read a room: the server time of the newest message they
 * have reached the bottom past. Kept in their profile so every view of the room
 * and every device agrees; this browser keeps a copy so the room can open on it
 * before the profile answers.
 */
export const chatLastReadKey = (chatPath: string, userId: string) =>
  `${chatPath}_lastRead_${userId}`;

/** The room's key in the profile's map — `guilds/g1/chat` reads better as `guilds:g1:chat`. */
export const chatReadKey = (chatPath: string) => chatPath.replace(/\//g, ":");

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

export const writeChatLastRead = (
  chatPath: string,
  userId: string,
  time: number,
) => {
  try {
    localStorage.setItem(chatLastReadKey(chatPath, userId), time.toString());
  } catch {
    // Storage off (private window): the profile still has it.
  }
};

/** The server time of a message, or null while it is still on its way up. */
export const sentAtMs = (message: ChatMessageType): number | null => {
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

/** The newest server time in the room — what "read to the bottom" marks. */
export const newestSentAt = (messages: ChatMessageType[]): number | null => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const sentAt = sentAtMs(messages[index]);
    if (sentAt !== null) return sentAt;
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

/**
 * What still waits since the read mark, live: how many messages from others and
 * when the first of them came. Feeds the "N new messages since…" bar.
 */
export const unreadSince = (
  messages: ChatMessageType[],
  lastReadAt: number | null,
  viewerId: string | null,
): { count: number; firstAt: number | null } => {
  if (lastReadAt === null) return { count: 0, firstAt: null };
  let count = 0;
  let firstAt: number | null = null;
  for (const message of messages) {
    const sentAt = sentAtMs(message);
    if (sentAt === null || sentAt <= lastReadAt) continue;
    if (message.userId === viewerId) continue;
    count += 1;
    if (firstAt === null) firstAt = sentAt;
  }
  return { count, firstAt };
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
