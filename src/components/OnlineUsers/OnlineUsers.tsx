import { cn } from "assets/lib/utils";
import { layoutLiveRow, liveNamesQuery } from "components/OnlineUsers/liveRow";
import { UserTooltip } from "components/UserTooltip/UserTooltip";
import {
  LiveMotivateCoin,
  LiveMotivatedMark,
  LiveMotivateSlot,
} from "feature/liveMotivate/components/LiveMotivateSlot";
import { liveSessionKey } from "feature/liveMotivate/liveMotivate.rules";
import { liveSentKey, useLiveMotivateStore } from "feature/liveMotivate/store/useLiveMotivateStore";
import { SupportAvatarRing } from "feature/supportTeam/components/SupportAvatarRing";
import { SupportMark } from "feature/supportTeam/components/SupportBadge";
import { useSupportTeam } from "feature/supportTeam/hooks/useSupportTeam";
import { sortSupportFirst } from "feature/supportTeam/utils/supportTeam.utils";
import { selectUserAuth } from "feature/user/store/userSlice";
import { motion } from "framer-motion";
import { useMediaQuery } from "hooks/useMediaQuery";
import { useOnlineUsers } from "hooks/useOnlineUsers";
import { useTranslation } from "hooks/useTranslation";
import type { ActivityPreview } from "layouts/LogsBoxLayout/components/Logs/ActivityStartModal";
import { Interpolate } from "lib/i18n/Interpolate";
import { Monitor, Smartphone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAppSelector } from "store/hooks";

type LiveUser = ReturnType<typeof useOnlineUsers>["onlineUsers"][number];

interface OnlineUsersProps {
  /** Opens what a practicing player is on right now — named in their card. */
  onOpenActivity?: (preview: ActivityPreview) => void;
  /** The row sits in the narrow community drawer. */
  contained?: boolean;
}

const LiveAvatar = ({ user, ring }: { user: LiveUser; ring: string }) => (
  <div
    className={cn(
      "relative h-10 w-10 overflow-hidden rounded-full bg-zinc-800",
      ring,
    )}>
    {user.avatar ? (
      <img
        src={user.avatar}
        alt={user.displayName}
        className='h-full w-full object-cover'
      />
    ) : (
      <div className='flex h-full w-full items-center justify-center bg-zinc-700 text-xs font-bold text-zinc-300'>
        {user.displayName?.[0] || "?"}
      </div>
    )}
  </div>
);

/**
 * Top-right: playing from the desktop app or a phone. A browser on a computer is the usual case
 * and wears nothing. The bottom-right corner belongs to the coin, the check and the heart.
 */
const DeviceMark = ({ platform }: { platform: LiveUser["platform"] }) => {
  const { t } = useTranslation("feed");
  if (platform !== "desktop" && platform !== "phone") return null;

  const Icon = platform === "phone" ? Smartphone : Monitor;

  return (
    <span className='absolute -right-1 -top-1 z-10 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-zinc-700 text-zinc-50 ring-2 ring-zinc-950'>
      <Icon className='h-[11px] w-[11px]' strokeWidth={2.6} aria-hidden />
      <span className='sr-only'>
        {t(platform === "phone" ? "community.on_phone" : "community.on_app")}
      </span>
    </span>
  );
};

/** Who is practicing and what, beside the face. */
const LiveName = ({ user }: { user: LiveUser }) => (
  <span className='block w-28'>
    <span className='block truncate text-sm font-semibold text-zinc-100'>
      {user.displayName}
    </span>
    <span className='mt-0.5 block truncate text-xs text-zinc-400'>
      {user.currentActivity?.exerciseTitle}
    </span>
  </span>
);

/** One half of the row: how many there are, and their faces under it. */
const LiveGroup = ({
  text,
  count,
  children,
}: {
  /** The label, with its `{{count}}` still in place. */
  text: string;
  count: number;
  children: ReactNode;
}) => (
  <div className='flex shrink-0 flex-col gap-3'>
    <p className='whitespace-nowrap px-1 text-xs font-medium text-zinc-400'>
      <Interpolate
        text={text}
        values={{
          count: (
            <span className='font-semibold tabular-nums text-zinc-100'>
              {count}
            </span>
          ),
        }}
      />
    </p>
    <div className='flex items-center pl-2'>{children}</div>
  </div>
);

/** The faces that didn't fit, as a number at the end of a stack. */
const MoreFaces = ({ count }: { count: number }) => (
  <div className='relative z-0 -ml-3 flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold tabular-nums text-zinc-400 ring-2 ring-zinc-950'>
    +{count}
  </div>
);

/**
 * Who is here right now: the players practicing, then everyone else online. They used to share one
 * stack, where a ring's colour was all that told them apart — and only the practicing ones can be
 * motivated, so each of those wears a coin until they have been.
 */
export const OnlineUsers = ({
  onOpenActivity,
  contained = false,
}: OnlineUsersProps) => {
  const { t } = useTranslation("feed");
  const { onlineUsers, isDbEnabled } = useOnlineUsers();
  const { isSupport, getSupportMember } = useSupportTeam();
  const myUid = useAppSelector(selectUserAuth);
  const sentLive = useLiveMotivateStore((state) => state.sent);

  // Filter unique users by UID to prevent duplicates
  const uniqueUsers = onlineUsers.filter(
    (user, index, all) => all.findIndex((other) => other.uid === user.uid) === index,
  );

  // Supporters lead each half: in a stack they sit on top of the overlap, so their gold
  // ring stays whole instead of being clipped by the next avatar.
  const sorted = sortSupportFirst(uniqueUsers, isSupport);
  const practicing = sorted.filter((user) => user.currentActivity);
  const online = sorted.filter((user) => !user.currentActivity);
  const namesQuery = liveNamesQuery(practicing.length, contained);
  const hasRoomForNames = useMediaQuery(namesQuery ?? "not all");
  const isNamed = namesQuery !== null && hasRoomForNames;
  const { shownPracticing, isPracticingStacked, shownOnline } = layoutLiveRow(
    practicing.length,
    online.length,
    isNamed,
  );

  if (!isDbEnabled || onlineUsers.length === 0) return null;

  const renderPracticing = (user: LiveUser, index: number) => {
    const supportMember = getSupportMember(user.uid);
    const canMotivate = !!myUid && user.uid !== myUid;
    const sessionKey = user.currentActivity ? liveSessionKey(user.currentActivity) : 0;
    const isMotivated = canMotivate && !!sentLive[liveSentKey(user.uid, sessionKey)];
    const avatar = (
      <LiveAvatar user={user} ring={supportMember ? "" : "ring-2 ring-cyan-500"} />
    );

    const avatarLink = (
      <UserTooltip
        userId={user.uid}
        currentActivity={user.currentActivity}
        onOpenActivity={onOpenActivity}>
        <Link href={`/user/${user.uid}`}>
          <div className='relative cursor-pointer transition-transform duration-base hover:-translate-y-1'>
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: [1, 1.2, 1], opacity: [0.5, 0.2, 0.5] }}
              transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
              className={cn(
                "absolute -inset-1 z-0 rounded-full",
                supportMember ? "bg-amber-400" : "bg-cyan-500",
              )}
            />

            {supportMember ? <SupportAvatarRing>{avatar}</SupportAvatarRing> : avatar}

            <DeviceMark platform={user.platform} />

            {/* Bottom-right: the coin you can still give, a check once you gave it. Your own
                avatar has neither, so it keeps the supporter's heart or the state dot. All carry
                a z-index so they sit above the ring layers. */}
            {isMotivated ? (
              <LiveMotivatedMark className='absolute -bottom-0.5 -right-0.5 z-10' />
            ) : canMotivate ? (
              <LiveMotivateCoin className='absolute -bottom-1 -right-1.5 z-10' />
            ) : supportMember ? (
              <SupportMark
                member={supportMember}
                className='absolute -bottom-0.5 -right-0.5 z-10'
              />
            ) : (
              <div className='absolute bottom-0 right-0 z-10 h-3 w-3 rounded-full border-2 border-zinc-950 bg-cyan-500' />
            )}
          </div>
        </Link>
      </UserTooltip>
    );

    return (
      <div
        key={user.uid}
        className={cn(
          "relative transition-all duration-base first:ml-0 hover:z-20",
          isPracticingStacked ? "-ml-3" : isNamed ? "ml-5" : "ml-3.5",
        )}
        style={{ zIndex: shownPracticing - index }}>
        {canMotivate ? (
          <LiveMotivateSlot
            recipientId={user.uid}
            recipientName={user.displayName}
            sessionKey={sessionKey}
            label={isNamed && <LiveName user={user} />}>
            {avatarLink}
          </LiveMotivateSlot>
        ) : (
          <div className='flex items-center gap-3.5'>
            {avatarLink}
            {isNamed && <LiveName user={user} />}
          </div>
        )}
      </div>
    );
  };

  const renderOnline = (user: LiveUser, index: number) => {
    const isSupporter = !!getSupportMember(user.uid);
    const avatar = (
      <LiveAvatar user={user} ring={isSupporter ? "" : "ring-2 ring-zinc-900"} />
    );

    return (
      <div
        key={user.uid}
        className='relative -ml-3 first:ml-0 hover:z-20'
        style={{ zIndex: shownOnline - index }}>
        <UserTooltip userId={user.uid}>
          <Link href={`/user/${user.uid}`} className='relative block'>
            {/* Dimmed by brightness, not opacity: in a stack the next face would show through. */}
            <div className='relative cursor-pointer brightness-75 saturate-50 transition-[filter] duration-base hover:brightness-100 hover:saturate-100'>
              {isSupporter ? <SupportAvatarRing>{avatar}</SupportAvatarRing> : avatar}
            </div>
            {/* Outside the dimmed face, so the mark stays as legible as on a practicing one. */}
            <DeviceMark platform={user.platform} />
          </Link>
        </UserTooltip>
      </div>
    );
  };

  return (
    <div className='flex max-w-full shrink-0 items-start gap-6'>
      {practicing.length > 0 && (
        <LiveGroup text={t("community.practicing")} count={practicing.length}>
          {practicing.slice(0, shownPracticing).map(renderPracticing)}
          {practicing.length > shownPracticing && (
            <MoreFaces count={practicing.length - shownPracticing} />
          )}
        </LiveGroup>
      )}
      {online.length > 0 && (
        <LiveGroup
          // "More" beside the practicing ones: they are online too, and the drawer's header
          // counts everybody.
          text={t(practicing.length > 0 ? "community.more_online" : "community.online")}
          count={online.length}>
          {online.slice(0, shownOnline).map(renderOnline)}
          {online.length > shownOnline && (
            <MoreFaces count={online.length - shownOnline} />
          )}
        </LiveGroup>
      )}
    </div>
  );
};
