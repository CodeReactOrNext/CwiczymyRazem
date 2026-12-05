import { useChatReadMark } from "feature/chat/hooks/useChatReadMark";
import { selectUserAuth } from "feature/user/store/userSlice";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { useAppSelector } from "store/hooks";
import { db } from "utils/firebase/client/firebase.utils";

/** A guild keeps its room under its own document — see `guildChatPath`. */
type GuildChatPath = `guilds/${string}/chat`;

/**
 * The room to count. `null` switches the listener off, for a room the player has no access to —
 * a guild chat before they have joined one.
 */
export type UnreadSource = "chats" | GuildChatPath;

/** How far back the badge looks: enough to say "something new", not a full history. */
const RECENT_LIMIT = 30;
/** With no read mark yet (a first visit), only the last hour counts as new. */
const FIRST_VISIT_WINDOW_MS = 3_600_000;

interface RecentMessage {
  userId: string | undefined;
  at: number | null;
}

/**
 * How many messages wait in a room. Counts against the same read mark the room itself moves,
 * so reading in the drawer clears the Home tab's count and the sidebar dot, here and on the
 * player's other devices.
 */
export const useUnreadMessages = (chatPath: UnreadSource | null) => {
  const uid = useAppSelector(selectUserAuth);
  const { mark } = useChatReadMark(chatPath, uid);
  const [recent, setRecent] = useState<{
    path: string;
    messages: RecentMessage[];
  } | null>(null);
  const [firstVisitSince] = useState(() => Date.now() - FIRST_VISIT_WINDOW_MS);

  useEffect(() => {
    if (!uid || !chatPath) return undefined;
    const recentQuery = query(
      collection(db, chatPath),
      orderBy("timestamp", "desc"),
      limit(RECENT_LIMIT),
    );
    return onSnapshot(
      recentQuery,
      (snapshot) => {
        setRecent({
          path: chatPath,
          messages: snapshot.docs.map((doc) => {
            const data = doc.data();
            const timestamp = data.timestamp as Timestamp | null | undefined;
            return {
              userId: data.userId as string | undefined,
              // A pending write has no server time yet — never news.
              at: timestamp?.toDate ? timestamp.toDate().getTime() : null,
            };
          }),
        });
      },
      (error) => {
        console.error(`Unread messages listener (${chatPath}) failed:`, error);
      },
    );
  }, [chatPath, uid]);

  const since = mark ?? firstVisitSince;
  const unreadCount =
    chatPath && recent?.path === chatPath
      ? recent.messages.filter(
          // Your own message is never news to you.
          (message) =>
            message.at !== null && message.userId !== uid && message.at > since,
        ).length
      : 0;

  return { unreadCount, hasNewMessages: unreadCount > 0 };
};
