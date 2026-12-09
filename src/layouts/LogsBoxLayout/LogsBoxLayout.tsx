import { Card } from "assets/components/ui/card";
import { cn } from "assets/lib/utils";
import Changelog, {
  hasRecentChanges,
  useChangelogData,
} from "components/Changelog/Changelog";
import { tabNavFadeClass, tabNavListClass } from "components/PageTabs/tabNav";
import { useRailEdges } from "components/PageTabs/useRailEdges";
import Chat from "feature/chat/Chat";
import { useUnreadMessages as useUnreadChatMessages } from "feature/chat/hooks/useUnreadMessages";
import { guildChatPath } from "feature/chat/services/chatService";
import type { AnyFirebaseLog } from "feature/logs/utils/groupConsecutiveLogs";
import {
  type CommunityTab,
  useCommunityDrawer,
} from "feature/logsBox/hooks/useCommunityDrawer";
import { selectUserGuildBadge } from "feature/user/store/userSlice";
import { AnimatePresence, m } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import LogsBoxButton from "layouts/LogsBoxLayout/components/LogsBoxButton";
import {
  feedScrollClass,
  MOBILE_TAB_SURFACE_CLASS,
  PANEL_SCROLL_CLASS,
  panelHeightClass,
  panelSurfaceClass,
} from "layouts/LogsBoxLayout/logsBoxPanel";
import { BookIcon, LogsIcon, MessageSquareMore, Shield } from "lucide-react";
import { useState } from "react";
import { useAppSelector } from "store/hooks";

import Logs from "./components/Logs";

type Category = CommunityTab;

interface LogsBoxLayoutProps {
  logs: AnyFirebaseLog[];
  currentUserId: string;
  className?: string; // Allow custom styles
  hasOlderLogs?: boolean;
  hasMoreLogs?: boolean;
  onLoadMoreLogs?: () => void;
  /**
   * The panel fills a box it doesn't own — the sidebar drawer — so every tab scrolls inside it
   * instead of growing the page. The height comes from `className`.
   */
  contained?: boolean;
}

const LogsBoxLayout = ({
  logs,
  currentUserId,
  className = "",
  hasOlderLogs = false,
  hasMoreLogs = false,
  onLoadMoreLogs,
  contained = false,
}: LogsBoxLayoutProps) => {
  const { t } = useTranslation("feed");
  const [localCategory, setLocalCategory] = useState<Category>("logs");
  // In the drawer the tab lives in its store: it outlasts closing the drawer, and a chat
  // notification can open the drawer straight on its room.
  const drawerTab = useCommunityDrawer((state) => state.tab);
  const setDrawerTab = useCommunityDrawer((state) => state.setTab);
  const showedCategory = contained ? drawerTab : localCategory;
  const setShowedCategory = contained ? setDrawerTab : setLocalCategory;
  const [changelogDotHidden, setChangelogDotHidden] = useState(false);
  const { ref: railRef, edges: railEdges } = useRailEdges<HTMLDivElement>();

  const guildBadge = useAppSelector(selectUserGuildBadge);
  const guildPath = guildBadge?.guildId
    ? guildChatPath(guildBadge.guildId)
    : null;

  // Leaving the guild while its tab is open falls back to the feed.
  const activeCategory =
    showedCategory === "guild" && !guildPath ? "logs" : showedCategory;

  // A chat room marks itself read while it is open (see Chat), so on the way in it still knows
  // where the player left off and can draw its "New" line there.
  const { unreadCount: unreadChats, hasNewMessages: hasNewChats } =
    useUnreadChatMessages("chats");

  const { unreadCount: unreadGuild, hasNewMessages: hasNewGuild } =
    useUnreadChatMessages(guildPath);

  const { changelog } = useChangelogData("2026-05");

  // Wyliczane w renderze: na serwerze i przed dociągnięciem changeloga jest
  // false, więc nie ma hydration mismatch (fetch i tak kończy się po mount).
  const hasNewChangelog =
    !changelogDotHidden &&
    typeof window !== "undefined" &&
    !!changelog?.entries &&
    hasRecentChanges(changelog.entries);

  // The drawer is for people, not release notes — the changelog stays on the dashboard.
  const showsChangelog = !contained;

  const handleCategoryChange = (category: Category) => {
    if (category === "changelog") {
      // Zapis "przeczytane" robi sam <Changelog/> po zamontowaniu — dzięki temu
      // przy tym otwarciu wpisy są jeszcze podświetlone, a znikną od następnego.
      setChangelogDotHidden(true);
    }
    setShowedCategory(category);
  };

  const tabButtons = (
    <>
      <LogsBoxButton
        title={t("activity")}
        active={activeCategory === "logs"}
        onClick={() => handleCategoryChange("logs")}
        Icon={LogsIcon}
      />
      <LogsBoxButton
        title={t("chat")}
        active={activeCategory === "chat"}
        onClick={() => handleCategoryChange("chat")}
        Icon={MessageSquareMore}
        notificationCount={unreadChats}
        hasNewMessages={hasNewChats}
      />
      {guildPath && (
        <LogsBoxButton
          title={t("guild")}
          active={activeCategory === "guild"}
          onClick={() => handleCategoryChange("guild")}
          Icon={Shield}
          notificationCount={unreadGuild}
          hasNewMessages={hasNewGuild}
        />
      )}
      {showsChangelog && (
        <LogsBoxButton
          title={t("changelog")}
          active={activeCategory === "changelog"}
          onClick={() => handleCategoryChange("changelog")}
          Icon={BookIcon}
          hasNewDot={hasNewChangelog}
        />
      )}
    </>
  );

  // On phones the panel is a screen-sized box whatever the tab, so the chat's composer and the
  // feed's tab rail stay on screen instead of being pushed down the page — see `logsBoxPanel`.
  const heightClass = panelHeightClass({
    tab: activeCategory,
    hasOwnHeight: className.includes("h-"),
  });

  // Inside a bounded box a tab scrolls on its own instead of the page.
  const scrollClass = feedScrollClass(contained);
  // The feed is made of cards; the other tabs need one around them once the panel isn't there.
  const tabSurfaceClass = contained ? "" : MOBILE_TAB_SURFACE_CLASS;

  return (
    <Card
      className={cn(
        "relative m-auto flex w-full min-w-0 flex-col rounded-lg text-xs leading-5 md:mt-0 lg:text-sm",
        heightClass,
        panelSurfaceClass(contained),
        className,
      )}>
      <div
        ref={railRef}
        className={cn(
          tabNavListClass,
          tabNavFadeClass(railEdges),
          "mb-4 shrink-0",
        )}>
        {tabButtons}
      </div>
      <AnimatePresence mode='wait' initial={false}>
        {activeCategory === "changelog" && (
          <m.div
            key='changelog'
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("mb-2", PANEL_SCROLL_CLASS, tabSurfaceClass, "sm:p-4")}>
            <Changelog month='2026-05' />
          </m.div>
        )}
        {activeCategory === "logs" && (
          <m.div
            key='logs'
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("mb-2", scrollClass)}>
            {logs && (
              <Logs
                logs={logs}
                currentUserId={currentUserId}
                hasOlderLogs={hasOlderLogs}
                hasMoreLogs={hasMoreLogs}
                onLoadMoreLogs={onLoadMoreLogs}
                contained={contained}
              />
            )}
          </m.div>
        )}
        {activeCategory === "chat" && (
          <m.div
            key='chat'
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("mb-2 min-h-0 flex-1", tabSurfaceClass)}>
            <Chat acceptsSharedCards={contained} />
          </m.div>
        )}
        {activeCategory === "guild" && guildPath && (
          <m.div
            key='guild'
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("mb-2 min-h-0 flex-1", tabSurfaceClass)}>
            <Chat chatPath={guildPath} />
          </m.div>
        )}
      </AnimatePresence>
    </Card>
  );
};

export default LogsBoxLayout;
