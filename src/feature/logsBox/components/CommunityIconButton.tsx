import { Button } from "assets/components/ui/button";
import { useUnreadMessages as useUnreadChatMessages } from "feature/chat/hooks/useUnreadMessages";
import { guildChatPath } from "feature/chat/services/chatService";
import { useCommunityDrawer } from "feature/logsBox/hooks/useCommunityDrawer";
import { selectUserGuildBadge } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { MessagesSquare } from "lucide-react";
import { useAppSelector } from "store/hooks";

interface CommunityIconButtonProps {
  /** Runs before the drawer opens — the mobile sidebar closes itself here. */
  onOpen?: () => void;
}

/**
 * Opens the activity feed and chats from the sidebar, next to the notifications bell and built the
 * same way: a square with its signal pinned to the corner, so the pair fits beside the logo.
 * The red dot is an unread message in the global or guild chat. New feed entries get no signal —
 * a person writing to you asks for attention, another logged session doesn't.
 */
export const CommunityIconButton = ({ onOpen }: CommunityIconButtonProps) => {
  const { t } = useTranslation("feed");
  const setOpen = useCommunityDrawer((state) => state.setOpen);

  const guildBadge = useAppSelector(selectUserGuildBadge);
  const { hasNewMessages: hasNewChat } = useUnreadChatMessages("chats");
  const { hasNewMessages: hasNewGuild } = useUnreadChatMessages(
    guildBadge?.guildId ? guildChatPath(guildBadge.guildId) : null,
  );
  const hasUnreadMessage = hasNewChat || hasNewGuild;

  const label = [
    t("community.label"),
    hasUnreadMessage && t("community.unread_messages"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Button
      type='button'
      variant='subtle'
      size='icon-touch'
      onClick={() => {
        onOpen?.();
        setOpen(true);
      }}
      title={t("community.title")}
      aria-label={label}
      className='group'>
      <MessagesSquare className='text-zinc-400 transition-colors group-hover:text-white' />
      {hasUnreadMessage && (
        <span className='absolute left-1 top-1 h-2 w-2 rounded-full bg-red-500' />
      )}
    </Button>
  );
};
