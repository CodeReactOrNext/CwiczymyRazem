import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import Avatar from "components/UI/Avatar";
import { UserTooltip } from "components/UserTooltip/UserTooltip";
import { format, isSameDay, isSameYear } from "date-fns";
import {
  AVATAR_COLUMN,
  AVATAR_GAP,
  AVATAR_INSET,
  AVATAR_INSET_END,
  AVATAR_SHRINK,
} from "feature/chat/chatLayout";
import { ChatAttachmentCard } from "feature/chat/components/ChatAttachmentCard";
import { ChatAttachmentPicker } from "feature/chat/components/ChatAttachmentPicker";
import { ChatComposer } from "feature/chat/components/ChatComposer";
import { ChatMessageMenu } from "feature/chat/components/ChatMessageMenu";
import {
  ChatMessageActions,
  ChatReactionChips,
} from "feature/chat/components/ChatReactions";
import {
  ChatSystemRow,
  isJoinRow,
} from "feature/chat/components/ChatSystemRow";
import { useChat } from "feature/chat/hooks/useChat";
import { useChatReadMark } from "feature/chat/hooks/useChatReadMark";
import { typingLabel, useChatTyping } from "feature/chat/hooks/useChatTyping";
import { useLongPress } from "feature/chat/hooks/useLongPress";
import { GLOBAL_CHAT_PATH } from "feature/chat/services/chatService";
import type {
  ChatMention,
  ChatMessageType,
  ChatReactionEmoji,
} from "feature/chat/types/chat.types";
import { foldGreetings } from "feature/chat/utils/chatGreetings";
import { splitByMentions } from "feature/chat/utils/chatMentions";
import {
  firstUnreadId,
  newestSentAt,
  sentAtMs,
  unreadReachesPastLoaded,
  unreadSince,
} from "feature/chat/utils/chatReadMark";
import {
  buildChatTimeline,
  chatDayKind,
} from "feature/chat/utils/chatTimeline";
import { GuildTagBadge } from "feature/guilds/components/GuildTagBadge";
import { useCommunityDrawer } from "feature/logsBox/hooks/useCommunityDrawer";
import { RecordingViewModal } from "feature/recordings/components/RecordingViewModal";
import { SupportAvatarRing } from "feature/supportTeam/components/SupportAvatarRing";
import { SupportBadge } from "feature/supportTeam/components/SupportBadge";
import { useSupportTeam } from "feature/supportTeam/hooks/useSupportTeam";
import { m } from "framer-motion";
import { useMediaQuery } from "hooks/useMediaQuery";
import { useOnlineUsers } from "hooks/useOnlineUsers";
import { useTranslation } from "hooks/useTranslation";
import { isKeyboardOpen, useVisualViewport } from "hooks/useVisualViewport";
import {
  type ActivityPreview,
  ActivityStartModal,
} from "layouts/LogsBoxLayout/components/Logs/ActivityStartModal";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import { transitions } from "lib/motion/motion";
import { Ellipsis } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { TOUCH_TARGET } from "utils/touchTarget";

/** Within this many pixels of the bottom still counts as "at the bottom". */
const BOTTOM_SLACK_PX = 80;

/**
 * Where the "New" line sits when the room opens on it: a quarter of the way down, so the last
 * thing read is still in view above it (LordApoth, 2026-12-05).
 */
const UNREAD_TOP_SHARE = 0.25;

/**
 * How long the room holds the line in place while recordings and cards load in above it — or
 * until the player scrolls, whichever comes first.
 */
const PIN_MS = 3_000;

/** The player is looking at the room: the tab is in front and the window has focus. */
const isWatching = () =>
  document.visibilityState === "visible" &&
  (typeof document.hasFocus !== "function" || document.hasFocus());

/** Where the "New" line is inside the scroller, in its own scroll coordinates. */
const markerTop = (scroller: HTMLElement, marker: HTMLElement) =>
  marker.getBoundingClientRect().top -
  scroller.getBoundingClientRect().top +
  scroller.scrollTop;

/** "14:02" today, "Tue 14:02" this year, the full date before that. */
const sinceFormat = (time: number, now: Date) =>
  isSameDay(time, now) ? "p" : isSameYear(time, now) ? "EEE p" : "d MMM yyyy p";

/**
 * Keeps iOS from selecting a held message's text and raising its callout over
 * our menu (which has Copy).
 */
const PRESSABLE =
  "[-webkit-touch-callout:none] [@media(hover:none)]:select-none";

/** Your message rising into place as you send it: the app's spring, let to overshoot a touch. */
const SEND_IN = { ...transitions.spring, damping: 24 };

/** The words of a message, with the people it tagged picked out. */
const MessageText = ({
  message,
  viewerId,
}: {
  message: ChatMessageType;
  viewerId: string | null;
}) => (
  <>
    {splitByMentions(message.message, message.mentions).map((segment, index) =>
      segment.type === "text" ? (
        <span key={index}>{segment.text}</span>
      ) : (
        <span
          key={index}
          className={cn(
            "font-semibold",
            segment.mention.id === viewerId
              ? "text-amber-300"
              : "text-cyan-300",
          )}>
          {segment.text}
        </span>
      ),
    )}
  </>
);

const EmptyRoom = ({
  isGuild,
  onSayHi,
}: {
  isGuild: boolean;
  onSayHi: () => void;
}) => {
  const { t } = useTranslation("chat");
  // A quiet room: Kostek waves — someone has to say hi first. The room is
  // already a panel, so no card of its own.
  return (
    <EmptyState
      mood='wave'
      className='h-full justify-center bg-transparent'
      title={t("empty_room.title")}
      description={isGuild ? t("empty_room.guild") : t("empty_room.everyone")}
      action={
        <Button type='button' onClick={onSayHi}>
          {t("empty_room.say_hi")}
        </Button>
      }
    />
  );
};

/** "Today", "Yesterday" or the date, centred between two days of talk. */
const DayDivider = ({ date }: { date: Date }) => {
  const { t } = useTranslation("chat");
  const locale = useDateFnsLocale();
  const now = new Date();
  const kind = chatDayKind(date, now);
  const label =
    kind === "today"
      ? t("time.today")
      : kind === "yesterday"
        ? t("time.yesterday")
        : format(
            date,
            date.getFullYear() === now.getFullYear()
              ? "EEEE, d MMMM"
              : "d MMMM yyyy",
            { locale },
          );

  return (
    <div className='mt-10 flex justify-center first:mt-0'>
      <time
        dateTime={format(date, "yyyy-MM-dd")}
        className='rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-300'>
        {label}
      </time>
    </div>
  );
};

/**
 * Where the player left off, as Discord draws it: a line across the room with
 * "New" at its end. Stays put for the visit, so it can be scrolled back to.
 */
const UnreadDivider = () => {
  const { t } = useTranslation("chat");
  return (
    <div
      data-unread-marker
      className='mt-10 flex items-center gap-3 first:mt-0'>
      <span aria-hidden className='h-px flex-1 bg-red-500/50' />
      <span className='text-xs font-semibold text-red-400'>
        {t("unread_marker")}
      </span>
    </div>
  );
};

/**
 * The ⋯ that opens a message's menu — only where there is no hover to reveal the
 * actions. Long-press opens the same menu, so this is a quiet hint: narrow and
 * dim beside the bubble, with the 44px tap area drawn by TOUCH_TARGET.
 */
const MoreButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation("chat");
  return (
    <button
      type='button'
      aria-label={t("menu.more")}
      onClick={onClick}
      className={cn(
        TOUCH_TARGET,
        "hidden h-6 w-5 shrink-0 items-center justify-center rounded text-zinc-600 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-500/60 active:text-zinc-300 [@media(hover:none)]:flex",
      )}>
      <Ellipsis className='h-4 w-4' />
    </button>
  );
};

/** What a single row needs to react, answer, or open its menu and attachments. */
interface MessageHandlers {
  viewerId: string | null;
  onReact: (message: ChatMessageType, emoji: ChatReactionEmoji) => void;
  onReply: (message: ChatMessageType) => void;
  onOpenMenu: (message: ChatMessageType) => void;
  onJumpTo: (messageId: string) => void;
  onOpenActivity: (preview: ActivityPreview) => void;
  onOpenRecording: (recordingId: string) => void;
}

const MessageRow = ({
  msg,
  isMe,
  isFirst,
  avatar,
  tagsMe,
  isFlashing,
  isFresh,
  handlers,
}: {
  msg: ChatMessageType;
  isMe: boolean;
  isFirst: boolean;
  avatar: React.ReactNode;
  tagsMe: boolean;
  isFlashing: boolean;
  /** Just sent from here — it rises in once; the history loads still. */
  isFresh: boolean;
  handlers: MessageHandlers;
}) => {
  const longPress = useLongPress(() => handlers.onOpenMenu(msg));

  return (
    <div
      data-message-id={msg.id}
      className={cn(
        "group/msg flex w-full",
        isMe ? "justify-end" : "justify-start",
        !isFirst && "mt-1.5",
      )}>
      <div
        className={cn(
          "flex min-w-0 max-w-[90%]",
          AVATAR_GAP,
          isMe ? "flex-row-reverse" : "flex-row",
        )}>
        {/* Avatar only on the first of a run */}
        <div className={cn("flex flex-shrink-0 justify-center", AVATAR_COLUMN)}>
          {isFirst && avatar}
        </div>

        <div
          className={cn(
            "flex min-w-0 flex-col",
            isMe ? "items-end" : "items-start",
          )}>
          <div
            className={cn(
              "flex min-w-0 max-w-full items-center gap-1",
              isMe && "flex-row-reverse",
            )}>
            {/* max-w-full, not just min-w-0: a quoted reply or a shared card has a
                wide minimum of its own, which would otherwise size the bubble and
                push it out past the edge of the column. */}
            <div
              className={cn("relative min-w-0 max-w-full", PRESSABLE)}
              {...longPress}>
              <ChatMessageActions
                onReact={(emoji) => handlers.onReact(msg, emoji)}
                onReply={() => handlers.onReply(msg)}
                className={cn("absolute -top-12", isMe ? "right-0" : "left-0")}
              />
              <m.div
                initial={isFresh ? { opacity: 0, y: 14, scale: 0.94 } : false}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={SEND_IN}
                style={{
                  transformOrigin: isMe ? "bottom right" : "bottom left",
                }}
                className={cn(
                  "flex flex-col gap-2.5 rounded-[18px] px-3.5 py-2.5 text-[15px] leading-relaxed transition-colors [overflow-wrap:anywhere] sm:px-4",
                  isMe
                    ? "bg-cyan-500/20 text-cyan-50"
                    : tagsMe
                      ? "bg-amber-500/15 text-amber-50"
                      : "bg-white/5 text-zinc-100",
                  isFirst && (isMe ? "rounded-tr-md" : "rounded-tl-md"),
                  isFlashing && "bg-cyan-500/30",
                )}>
                {msg.replyTo && (
                  <button
                    type='button'
                    onClick={() => handlers.onJumpTo(msg.replyTo!.id)}
                    className='flex min-w-0 max-w-full flex-col gap-0.5 rounded-xl bg-white/5 px-3 py-2 text-left text-sm leading-snug transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-500/60 hover:bg-white/10'>
                    <span className='font-semibold text-zinc-200'>
                      ↪ {msg.replyTo.username}
                    </span>
                    <span className='truncate text-zinc-400'>
                      {msg.replyTo.message}
                    </span>
                  </button>
                )}
                {msg.message && (
                  <span className='whitespace-pre-wrap'>
                    <MessageText message={msg} viewerId={handlers.viewerId} />
                  </span>
                )}
                {msg.attachment && (
                  <div className='w-72 max-w-full'>
                    <ChatAttachmentCard
                      attachment={msg.attachment}
                      onOpenActivity={handlers.onOpenActivity}
                      onOpenRecording={handlers.onOpenRecording}
                    />
                  </div>
                )}
              </m.div>
            </div>
            <MoreButton onClick={() => handlers.onOpenMenu(msg)} />
          </div>

          <ChatReactionChips
            reactions={msg.likes}
            viewerId={handlers.viewerId}
            onToggle={(emoji) => handlers.onReact(msg, emoji)}
            alignEnd={isMe}
          />
        </div>
      </div>
    </div>
  );
};

/** A server event (a join, a level, a cleared quest) — reactions, but nobody to reply to. */
const EventRow = ({
  msg,
  greeters,
  onSayHi,
  handlers,
}: {
  msg: ChatMessageType;
  greeters: ChatMessageType[];
  onSayHi?: () => void;
  handlers: MessageHandlers;
}) => {
  const longPress = useLongPress(() => handlers.onOpenMenu(msg));
  const isJoin = isJoinRow(msg);

  return (
    <div
      data-message-id={msg.id}
      className={cn(
        "group/msg relative mt-8 flex flex-col first:mt-0",
        isJoin ? "items-start" : "items-center",
      )}>
      <ChatMessageActions
        onReact={(emoji) => handlers.onReact(msg, emoji)}
        className={cn(
          "absolute -top-12",
          // Past the avatar column, over the bubble like a message's.
          isJoin ? "left-[52px]" : "left-1/2 -translate-x-1/2",
        )}
      />
      <div
        className={cn(
          "flex w-full items-center gap-1",
          isJoin ? "justify-start" : "justify-center",
          PRESSABLE,
        )}
        {...longPress}>
        <ChatSystemRow message={msg} onSayHi={onSayHi} greeters={greeters} />
        <MoreButton onClick={() => handlers.onOpenMenu(msg)} />
      </div>
      <div className={cn(isJoin && AVATAR_INSET)}>
        <ChatReactionChips
          reactions={msg.likes}
          viewerId={handlers.viewerId}
          onToggle={(emoji) => handlers.onReact(msg, emoji)}
        />
      </div>
    </div>
  );
};

/**
 * `chatPath` picks the room; omitted, it is the global one. `acceptsSharedCards`
 * marks the drawer's global room: the one "Share to chat" elsewhere in the app
 * drops its card into.
 */
const Chat = ({
  chatPath = GLOBAL_CHAT_PATH,
  acceptsSharedCards = false,
}: { chatPath?: string; acceptsSharedCards?: boolean } = {}) => {
  const {
    error,
    messages,
    isLoading,
    hasOlder,
    isLoadingOlder,
    loadOlder,
    newMessage,
    sendMessage,
    setNewMessage,
    toggleReaction,
    replyTo,
    startReply,
    cancelReply,
    attachment,
    setAttachment,
    addMention,
    currentUserId,
    currentUserName,
  } = useChat(chatPath);

  const { t } = useTranslation("chat");
  const dateLocale = useDateFnsLocale();
  const isGuild = chatPath !== GLOBAL_CHAT_PATH;
  // The message whose menu is open — a held finger or ⋯ on a touch screen.
  const [menuMessage, setMenuMessage] = useState<ChatMessageType | null>(null);
  const [flashMessageId, setFlashMessageId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activity, setActivity] = useState<ActivityPreview | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const { getSupportMember } = useSupportTeam();
  const { typingNames, notifyTyping, stopTyping } = useChatTyping(
    chatPath,
    currentUserId,
    currentUserName,
  );
  // Tagging is for the people in the room: in a guild that is who has spoken there, globally it
  // is also whoever is online right now.
  const { onlineUsers } = useOnlineUsers(!isGuild);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const atBottomRef = useRef(true);
  const lastMessageIdRef = useRef<string | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  // While the keyboard is up on a phone the room is capped to what is left above it, so the
  // composer sits on the keyboard and the newest messages stay in view right above it.
  const isPhone = useMediaQuery("(max-width: 639px)");
  const [isComposing, setIsComposing] = useState(false);
  const viewport = useVisualViewport(isPhone && isComposing);
  const keyboardOpen = isKeyboardOpen(viewport);
  // Far enough up the history that the newest messages are a screen or more away.
  const [isFarFromBottom, setIsFarFromBottom] = useState(false);

  const {
    mark: readUpTo,
    ready: readReady,
    markRead,
  } = useChatReadMark(chatPath, currentUserId);

  // What comes in after the room was opened is the conversation, not "new" — see firstUnreadId.
  const [enteredAt] = useState(() => Date.now());
  // Where the player had read up to as they walked in. The line is drawn there for the whole
  // visit, as on Discord, even once they catch up. Taken once the profile's marks are in, so a
  // room opened here draws its line where the phone or the drawer left off.
  const readMarkKey = `${chatPath}|${currentUserId}`;
  const [visitMark, setVisitMark] = useState<{
    key: string;
    lastReadAt: number | null;
    enteredAt: number;
  } | null>(null);
  if (readReady && visitMark?.key !== readMarkKey) {
    setVisitMark({ key: readMarkKey, lastReadAt: readUpTo, enteredAt });
  }
  const visit = visitMark?.key === readMarkKey ? visitMark : null;
  // The line after the room opened: moved onto a message that came while the player wasn't
  // looking, or taken away once they answer. Until then it stays where entry drew it.
  const [movedLine, setMovedLine] = useState<{
    key: string;
    id: string | null;
  } | null>(null);

  const { visible: visibleMessages, greetersById } = useMemo(
    () => foldGreetings(messages),
    [messages],
  );

  const unreadFromId = useMemo(() => {
    if (movedLine?.key === readMarkKey) return movedLine.id;
    if (!visit) return null;
    return firstUnreadId(
      visibleMessages,
      visit.lastReadAt,
      visit.enteredAt,
      currentUserId,
    );
  }, [movedLine, readMarkKey, visit, visibleMessages, currentUserId]);

  const timeline = useMemo(
    () => buildChatTimeline(visibleMessages, undefined, unreadFromId),
    [visibleMessages, unreadFromId],
  );

  // What still waits, live: the drawer or another device reading moves it too.
  const unread = useMemo(
    () => unreadSince(visibleMessages, readUpTo, currentUserId),
    [visibleMessages, readUpTo, currentUserId],
  );
  const unreadPastLoaded =
    hasOlder && unreadReachesPastLoaded(messages, readUpTo);

  const lastMessage =
    messages.length > 0 ? messages[messages.length - 1] : null;

  // Everything loaded is unread: the line is further up, so the room reaches back for it
  // (as far as "Show older" could) before it settles on a spot.
  const lookingForUnread =
    !isLoading &&
    !!visit &&
    hasOlder &&
    unreadReachesPastLoaded(messages, visit.lastReadAt);

  useEffect(() => {
    if (lookingForUnread && !isLoadingOlder) loadOlder();
  }, [lookingForUnread, isLoadingOlder, loadOlder]);

  // Caught up: the room is read to its newest message — here, in every other view of it and on
  // the player's other devices. Only ever called from the bottom of the room, from sending, or
  // from "Mark as read": opening the room is not reading it.
  const catchUp = useCallback(() => {
    const newest = newestSentAt(messages);
    if (newest !== null) markRead(newest);
  }, [messages, markRead]);

  const positionedRef = useRef(false);
  const pinnedUntilRef = useRef(0);

  const syncScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = gap < BOTTOM_SLACK_PX;
    atBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
    setIsFarFromBottom(gap > el.clientHeight);
    if (atBottom && positionedRef.current && isWatching()) catchUp();
  }, [catchUp]);

  // The line a quarter of the way down, or the bottom when everything after it fits on screen.
  const placeAtLine = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const marker = el.querySelector<HTMLElement>("[data-unread-marker]");
    if (!marker) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    const top = markerTop(el, marker);
    el.scrollTop =
      el.scrollHeight - top <= el.clientHeight
        ? el.scrollHeight
        : top - el.clientHeight * UNREAD_TOP_SHARE;
  }, []);

  // Where the room opens: on the "New" line, held there while it settles. Then it follows the
  // conversation only when there is something new at the bottom, and only when the player was
  // already there (or wrote it). A like or an edit changes `messages` too, and someone reading
  // further up shouldn't be yanked down by either.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || isLoading || !visit) return;

    if (!positionedRef.current) {
      if (lookingForUnread || isLoadingOlder) return;
      positionedRef.current = true;
      lastMessageIdRef.current = lastMessage?.id ?? null;
      pinnedUntilRef.current = Date.now() + PIN_MS;
      placeAtLine();
      syncScroll();
      return;
    }

    const lastId = lastMessage?.id ?? null;
    if (!lastMessage || !lastId || lastId === lastMessageIdRef.current) return;
    lastMessageIdRef.current = lastId;

    const mine = lastMessage.userId === currentUserId;
    const following = atBottomRef.current || mine;
    if (following) el.scrollTop = el.scrollHeight;
    if (following && isWatching()) {
      catchUp();
      return;
    }
    if (mine) return;

    // It came while the player wasn't looking. The line goes above it — unless they are still
    // working through older unread messages, which keep theirs.
    const lineMessage = unreadFromId
      ? messages.find((message) => message.id === unreadFromId)
      : undefined;
    const lineAt = lineMessage ? sentAtMs(lineMessage) : null;
    const lineIsRead =
      lineAt !== null && readUpTo !== null && lineAt <= readUpTo;
    if (!unreadFromId || lineIsRead) {
      // Decided by where the player is scrolled and whether the window has focus at the moment
      // the message lands — neither lives in React state, so this can't be derived in render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMovedLine({ key: readMarkKey, id: lastId });
    }
  }, [
    lastMessage,
    currentUserId,
    isLoading,
    visit,
    lookingForUnread,
    isLoadingOlder,
    unreadFromId,
    messages,
    readUpTo,
    readMarkKey,
    placeAtLine,
    syncScroll,
    catchUp,
  ]);

  // Back to the window with the newest messages on screen: that is reading them.
  useEffect(() => {
    const onReturn = () => {
      if (positionedRef.current && atBottomRef.current && isWatching()) {
        catchUp();
      }
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [catchUp]);

  // The player took over the scrolling: stop holding the line in place.
  const releasePin = () => {
    pinnedUntilRef.current = 0;
  };

  // "Show older" adds messages above the ones being read: keep those where they are on screen.
  const olderAnchorRef = useRef<{ height: number; top: number } | null>(null);
  const showOlder = () => {
    const el = scrollRef.current;
    if (!el || isLoadingOlder) return;
    olderAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
    loadOlder();
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const anchor = olderAnchorRef.current;
    if (!el || !anchor) return;
    el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
    if (!isLoadingOlder) olderAnchorRef.current = null;
  }, [messages, isLoadingOlder]);

  // The room changes size when the keyboard opens or the panel animates in, and its content
  // grows as recordings and cards load. While the line is held, it goes back to its spot;
  // otherwise whoever was reading the newest messages keeps them in view.
  const showsList = isLoading || messages.length > 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      if (!positionedRef.current) return;
      if (Date.now() < pinnedUntilRef.current) placeAtLine();
      else if (atBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [placeAtLine, showsList]);

  // Once the room has shrunk to fit above the keyboard, bring the field back into view if the
  // browser had panned the page away from it.
  useEffect(() => {
    if (keyboardOpen) inputRef.current?.scrollIntoView({ block: "nearest" });
  }, [keyboardOpen]);

  const showUnreadBar =
    !isAtBottom && unread.count > 0 && unread.firstAt !== null;
  const showJumpBar = isFarFromBottom && !showUnreadBar;

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const jumpToMessage = (messageId: string) => {
    const target = scrollRef.current?.querySelector(
      `[data-message-id="${CSS.escape(messageId)}"]`,
    );
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashMessageId(messageId);
    setTimeout(() => setFlashMessageId(null), 1500);
  };

  const mentionCandidates = useMemo((): ChatMention[] => {
    const byId = new Map<string, ChatMention>();
    // Most recent speakers first — they are who a reply is most likely aimed at.
    for (const message of [...messages].reverse()) {
      if (
        message.userId &&
        message.userId !== "system" &&
        message.userId !== currentUserId &&
        message.username &&
        !byId.has(message.userId)
      ) {
        byId.set(message.userId, {
          id: message.userId,
          username: message.username,
        });
      }
    }
    for (const user of onlineUsers) {
      if (
        user.uid !== currentUserId &&
        user.displayName &&
        !byId.has(user.uid)
      ) {
        byId.set(user.uid, { id: user.uid, username: user.displayName });
      }
    }
    return [...byId.values()];
  }, [messages, onlineUsers, currentUserId]);

  const focusInput = () =>
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });

  const pendingAttachment = useCommunityDrawer(
    (state) => state.pendingAttachment,
  );
  useEffect(() => {
    if (!acceptsSharedCards || !pendingAttachment) return;
    setAttachment(pendingAttachment);
    useCommunityDrawer.getState().clearPendingAttachment();
    focusInput();
  }, [acceptsSharedCards, pendingAttachment, setAttachment]);

  const greet = (message: ChatMessageType) => {
    startReply(message);
    addMention({ id: message.userId, username: message.username });
    setNewMessage(`@${message.username} ${t("greetings.welcome")} `);
    focusInput();
  };

  const handleSubmit = (event: React.FormEvent) => {
    stopTyping();
    // Answering is catching up: the line has done its job, as on Discord.
    if (unreadFromId) setMovedLine({ key: readMarkKey, id: null });
    catchUp();
    return sendMessage(event);
  };

  const handlers: MessageHandlers = {
    viewerId: currentUserId,
    onReact: (message, emoji) => {
      if (message.id) toggleReaction(message.id, emoji);
    },
    onReply: (message) => {
      startReply(message);
      focusInput();
    },
    onOpenMenu: setMenuMessage,
    onJumpTo: jumpToMessage,
    onOpenActivity: setActivity,
    onOpenRecording: setRecordingId,
  };

  const avatarFor = (msg: ChatMessageType) => {
    const avatar = (
      <Avatar
        size='sm'
        name={msg.username}
        avatarURL={msg.userPhotoURL}
        className={AVATAR_SHRINK}
      />
    );
    return (
      <UserTooltip userId={msg.userId}>
        <div className='mt-0.5'>
          {getSupportMember(msg.userId) ? (
            <SupportAvatarRing>{avatar}</SupportAvatarRing>
          ) : (
            avatar
          )}
        </div>
      </UserTooltip>
    );
  };

  return (
    // On a phone the room already sits in the feed's card, so it drops its own surface there
    // rather than nesting a second card (and its padding) inside the first.
    <div
      className='flex h-full flex-col overflow-hidden sm:rounded-lg sm:bg-zinc-950/40'
      style={
        keyboardOpen && viewport ? { maxHeight: viewport.height } : undefined
      }
      onFocus={(event) => {
        if ((event.target as EventTarget) === inputRef.current)
          setIsComposing(true);
      }}
      onBlur={(event) => {
        if ((event.target as EventTarget) === inputRef.current)
          setIsComposing(false);
      }}
      // Esc marks the room read, as on Discord — unless something inside used it first (the @
      // list closing). Menus and dialogs render in portals, so their Esc never counts.
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          catchUp();
        }
      }}>
      <div className='relative min-h-0 flex-1'>
        <div
          ref={scrollRef}
          onScroll={syncScroll}
          onWheel={releasePin}
          onTouchStart={releasePin}
          onPointerDown={releasePin}
          onKeyDown={releasePin}
          // overflow-x-hidden: a vertical scroller scrolls sideways too unless told not to, and
          // the hover actions over a bubble (invisible until hovered, but laid out) reach past
          // a phone-width column — which gave the room a second, sideways scrollbar.
          // px-2 on a phone: the supporter's gold ring sits 4px outside the avatar, and with
          // no padding the clip above shaved it, and the edge of the avatar, off both sides.
          // overflow-anchor none: "Show older" holds the reading spot itself, and the browser's own
          // anchoring would move it a second time.
          className='h-full overflow-y-auto overflow-x-hidden px-2 py-4 scrollbar scrollbar-track-transparent scrollbar-thumb-zinc-700 [overflow-anchor:none] sm:px-6 sm:py-6'>
          {!isLoading && messages.length === 0 ? (
            <EmptyRoom
              isGuild={isGuild}
              onSayHi={() => {
                setNewMessage(
                  `${isGuild ? t("greetings.hi_guild") : t("greetings.hi_everyone")} `,
                );
                focusInput();
              }}
            />
          ) : (
            <div className='flex flex-col'>
              {hasOlder && !lookingForUnread && (
                <div className='mb-10 flex justify-center'>
                  <Button
                    type='button'
                    variant='subtle'
                    size='sm'
                    loading={isLoadingOlder}
                    onClick={showOlder}>
                    {t("load_older")}
                  </Button>
                </div>
              )}
              {timeline.map((entry) => {
                if (entry.kind === "day") {
                  return <DayDivider key={entry.key} date={entry.date} />;
                }

                if (entry.kind === "unread") {
                  return <UnreadDivider key={entry.key} />;
                }

                if (entry.kind === "event") {
                  const msg = entry.message;
                  const greeters = (msg.id && greetersById.get(msg.id)) || [];
                  const canGreet =
                    msg.userId !== currentUserId &&
                    msg.userId !== "system" &&
                    !greeters.some((g) => g.userId === currentUserId);
                  return (
                    <EventRow
                      key={entry.key}
                      msg={msg}
                      greeters={greeters}
                      onSayHi={canGreet ? () => greet(msg) : undefined}
                      handlers={handlers}
                    />
                  );
                }

                const [first] = entry.messages;
                const isMe = entry.userId === currentUserId;
                const supportMember = getSupportMember(entry.userId);

                return (
                  <section
                    key={entry.key}
                    className={cn(
                      "mt-8 flex flex-col first:mt-0",
                      isMe ? "items-end" : "items-start",
                    )}>
                    {/* One line, whatever the width: on a phone the name, tag, badge and time
                        used to wrap ("11:10 / PM"). The name is the one part that gives
                        way — it truncates, the rest keep their size. */}
                    <header
                      className={cn(
                        "mb-2 flex min-w-0 max-w-full items-center gap-2 whitespace-nowrap",
                        isMe
                          ? cn(AVATAR_INSET_END, "flex-row-reverse")
                          : AVATAR_INSET,
                      )}>
                      <UserTooltip userId={first.userId}>
                        <span className='min-w-0 truncate text-sm font-semibold text-zinc-100'>
                          {first.username}
                        </span>
                      </UserTooltip>
                      {/* Outside the tooltip on purpose — its trigger takes a
                          single child, and the tag belongs beside the name
                          rather than inside what opens the card. Not on a
                          phone: there the line is for the name, and a
                          supporter still shows by the ring round the avatar. */}
                      <span className='hidden sm:contents'>
                        <GuildTagBadge badge={first.guildBadge} />
                        {supportMember && (
                          <SupportBadge member={supportMember} />
                        )}
                      </span>
                      <time
                        dateTime={entry.sentAt.toISOString()}
                        className='shrink-0 text-[11px] tabular-nums text-zinc-400 sm:text-xs'>
                        {format(entry.sentAt, "p", { locale: dateLocale })}
                      </time>
                    </header>

                    {entry.messages.map((msg, index) => (
                      <MessageRow
                        key={msg.id ?? `${entry.key}-${index}`}
                        msg={msg}
                        isMe={isMe}
                        isFirst={index === 0}
                        avatar={avatarFor(msg)}
                        tagsMe={
                          !isMe &&
                          !!(
                            msg.mentions?.some(
                              (mention) => mention.id === currentUserId,
                            ) || msg.replyTo?.userId === currentUserId
                          )
                        }
                        isFlashing={flashMessageId === msg.id}
                        // A write still on its way to the server has no timestamp yet: that is
                        // the message just sent from here, not one loaded with the history.
                        isFresh={isMe && !msg.timestamp}
                        handlers={handlers}
                      />
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {showUnreadBar && unread.firstAt !== null && (
          <div
            aria-live='polite'
            className='absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-red-950/90 py-1.5 pl-4 pr-2 text-sm text-red-100 backdrop-blur-sm sm:pl-6'>
            <span className='min-w-0 flex-1 truncate'>
              {unreadPastLoaded
                ? t("unread_bar_more", {
                    n: unread.count,
                    time: format(
                      unread.firstAt,
                      sinceFormat(unread.firstAt, new Date()),
                      {
                        locale: dateLocale,
                      },
                    ),
                  })
                : t("unread_bar", {
                    count: unread.count,
                    time: format(
                      unread.firstAt,
                      sinceFormat(unread.firstAt, new Date()),
                      {
                        locale: dateLocale,
                      },
                    ),
                  })}
            </span>
            <Button type='button' size='sm' variant='subtle' onClick={catchUp}>
              {t("mark_read")}
            </Button>
          </div>
        )}

        {/* On a phone "typing…" floats here rather than taking a line under the composer. */}
        {typingNames.length > 0 && !showJumpBar && (
          <p
            aria-live='polite'
            className='pointer-events-none absolute bottom-2 left-2 max-w-[70%] truncate rounded-full bg-zinc-900 px-3 py-1 text-xs text-zinc-400 sm:hidden'>
            {typingLabel(typingNames)}
          </p>
        )}

        {showJumpBar && (
          <div className='absolute inset-x-3 bottom-3 z-10 flex items-center gap-3 rounded-xl bg-zinc-800 py-1.5 pl-4 pr-1.5 text-sm text-zinc-300'>
            <span className='min-w-0 flex-1 truncate'>{t("older_view")}</span>
            <Button type='button' size='sm' onClick={jumpToLatest}>
              {t("jump_present")}
            </Button>
          </div>
        )}
      </div>

      <ChatComposer
        value={newMessage}
        onChange={setNewMessage}
        onSubmit={handleSubmit}
        placeholder={t("send_placeholder")}
        inputRef={inputRef}
        replyTo={replyTo}
        onCancelReply={cancelReply}
        attachment={attachment}
        onClearAttachment={() => setAttachment(null)}
        onOpenPicker={() => setPickerOpen(true)}
        mentionCandidates={mentionCandidates}
        onMention={addMention}
        onTyping={notifyTyping}
        typingText={typingLabel(typingNames)}
        error={error}
      />

      <ChatMessageMenu
        message={menuMessage}
        viewerId={currentUserId}
        onClose={() => setMenuMessage(null)}
        onReact={handlers.onReact}
        // Server events take reactions only — there is nobody to answer.
        onReply={
          menuMessage && (!menuMessage.type || menuMessage.type === "message")
            ? handlers.onReply
            : undefined
        }
      />

      <ChatAttachmentPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        userId={currentUserId}
        onPick={(picked) => {
          setAttachment(picked);
          focusInput();
        }}
      />

      {activity && (
        <ActivityStartModal
          preview={activity}
          onClose={() => setActivity(null)}
        />
      )}

      <RecordingViewModal
        isOpen={!!recordingId}
        onClose={() => setRecordingId(null)}
        recordingId={recordingId}
      />
    </div>
  );
};

export default Chat;
