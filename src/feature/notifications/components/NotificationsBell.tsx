import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { CountBadge } from "components/CountBadge/CountBadge";
import { EmptyState } from "components/EmptyState/EmptyState";
import Avatar from "components/UI/Avatar";
import { formatDistanceToNow } from "date-fns";
import { useCommunityDrawer } from "feature/logsBox/hooks/useCommunityDrawer";
import { DailyResultBoard } from "feature/notifications/components/DailyResultBoard";
import { useAppNotifications } from "feature/notifications/hooks/useAppNotifications";
import {
  notificationChatTab,
  notificationHref,
  placeSuffix,
} from "feature/notifications/services/notification.service";
import { PickIcon } from "feature/picks/components/PickIcon";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import { Interpolate } from "lib/i18n/Interpolate";
import type { Translate } from "lib/i18n/translate";
import {
  ArrowRight,
  AtSign,
  Bell,
  CheckCheck,
  CircleCheck,
  Dumbbell,
  Gem,
  Heart,
  HeartHandshake,
  Hourglass,
  ListMusic,
  Map as MapIcon,
  Medal,
  MessageSquare,
  Reply,
  Store,
  Swords,
  Trophy,
  Zap,
} from "lucide-react";
import { useRouter } from "next/router";
import { type ReactNode, useState } from "react";
import { useAppSelector } from "store/hooks";

const chatLabel = (verb: "mentioned" | "replied") =>
  function ChatNotificationLabel(n: any, t: Translate) {
    return (
      <span>
        {t(
          `bell.chat.${verb}_${n.chatPath?.startsWith("guilds/") ? "guild" : "chat"}`,
        )}
        {n.messageSnippet && (
          <span className='mt-1 block truncate text-xs italic text-zinc-500'>
            &ldquo;{n.messageSnippet}&rdquo;
          </span>
        )}
      </span>
    );
  };

// The tint behind each type's icon, in the colour of what the notification is about (Fame amber,
// social cyan, success emerald) rather than a solid fill with a white glyph.
const toneClass = {
  cyan: "bg-cyan-500/10 text-cyan-400",
  amber: "bg-amber-500/10 text-amber-400",
  emerald: "bg-emerald-500/10 text-emerald-400",
  orange: "bg-orange-500/10 text-orange-400",
  rose: "bg-rose-500/10 text-rose-400",
  zinc: "bg-zinc-800 text-zinc-400",
};

const typeConfig = {
  chat_mention: {
    icon: <AtSign />,
    tone: "cyan",
    label: chatLabel("mentioned"),
  },
  chat_reply: {
    icon: <Reply />,
    tone: "cyan",
    label: chatLabel("replied"),
  },
  like: {
    icon: <Heart className='fill-current' />,
    tone: "rose",
    label: (_n: any, t: Translate) => t("bell.like"),
  },
  comment: {
    icon: <MessageSquare className='fill-current' />,
    tone: "cyan",
    label: (_n: any, t: Translate) => t("bell.comment"),
  },
  reaction: {
    icon: (
      <img src='/images/tokens/coin.png' alt='' className='object-contain' />
    ),
    tone: "amber",
    // Reactions recorded before the amount was stored have no number to show, so they just say
    // what happened instead of quoting one that was never actually awarded.
    label: (n: any, t: Translate) =>
      n.fameAwarded ? (
        <span className='inline-flex items-center gap-1'>
          {t("bell.reaction_fame", { fame: n.fameAwarded })}
          <img
            src='/images/tokens/coin.png'
            alt='coin'
            className='h-3 w-3 object-contain'
          />
        </span>
      ) : (
        t("bell.reaction")
      ),
  },
  pick: {
    icon: <PickIcon className='h-3 w-3' />,
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span className='inline-flex items-center gap-1'>
        {t("bell.pick", { fame: n.fameAwarded ?? 0 })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  live_motivate: {
    icon: (
      <img src='/images/tokens/coin.png' alt='' className='object-contain' />
    ),
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span className='inline-flex items-center gap-1'>
        {t("bell.live_motivate", { fame: n.fameAwarded ?? 0 })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  season_reward: {
    icon: <Trophy className='fill-current' />,
    tone: "amber",
    label: (n: any, t: Translate) =>
      t("bell.season_reward", {
        fame: n.fameAwarded,
        place: t("bell.ordinal", {
          place: n.place,
          suffix: placeSuffix(n.place),
        }),
      }),
  },
  season_start: {
    icon: <Zap className='fill-current' />,
    tone: "emerald",
    label: (_n: any, t: Translate) => t("bell.season_start"),
  },
  marketplace_sold: {
    icon: <Store />,
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.sold")}
          values={{
            item: n.itemName ? (
              <span className='font-semibold text-zinc-100'>{n.itemName}</span>
            ) : (
              t("bell.item")
            ),
            fame: `+${n.fameAwarded}`,
          }}
        />
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  marketplace_request_filled: {
    icon: <Store />,
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.request_filled")}
          values={{
            item: (
              <span className='font-semibold text-zinc-100'>{n.itemName}</span>
            ),
            fame: n.fameAwarded,
          }}
        />
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  playlist_saved: {
    icon: <ListMusic />,
    tone: "emerald",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.playlist_saved")}
          values={{
            name: n.playlistName ? (
              <span className='font-semibold text-zinc-100'>
                {n.playlistName}
              </span>
            ) : (
              ""
            ),
          }}
        />{" "}
        {t("bell.you_got", { fame: n.fameAwarded })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  playlist_liked: {
    icon: <Heart className='fill-current' />,
    tone: "rose",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.playlist_liked")}
          values={{
            name: n.playlistName ? (
              <span className='font-semibold text-zinc-100'>
                {n.playlistName}
              </span>
            ) : (
              ""
            ),
          }}
        />{" "}
        {t("bell.you_got", { fame: n.fameAwarded })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  exercise_thanked: {
    icon: <HeartHandshake />,
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.exercise_thanked")}
          values={{
            name: n.exerciseTitle ? (
              <span className='font-semibold text-zinc-100'>
                {n.exerciseTitle}
              </span>
            ) : (
              t("bell.exercise_thanked_fallback")
            ),
          }}
        />{" "}
        {t("bell.you_got", { fame: n.fameAwarded })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  exercise_completed: {
    icon: <Dumbbell />,
    tone: "emerald",
    label: (n: any, t: Translate) => (
      <span className='inline-flex flex-wrap items-center gap-1'>
        <Interpolate
          text={t("bell.exercise_completed")}
          values={{
            name: n.exerciseTitle ? (
              <span className='font-semibold text-zinc-100'>
                {n.exerciseTitle}
              </span>
            ) : (
              ""
            ),
          }}
        />{" "}
        {t("bell.you_got", { fame: n.fameAwarded })}
        <img
          src='/images/tokens/coin.png'
          alt='coin'
          className='h-3 w-3 object-contain'
        />
      </span>
    ),
  },
  daily_exercise_win: {
    icon: <Trophy className='fill-current' />,
    tone: "amber",
    label: (n: any, t: Translate) => (
      <span>
        <Interpolate
          text={t("bell.daily_win")}
          values={{
            prize: (
              <span className='font-semibold text-zinc-100'>
                {n.prizeName ?? t("bell.your_prize")}
              </span>
            ),
          }}
        />
      </span>
    ),
  },
  daily_exercise_place: {
    icon: <Medal />,
    tone: "cyan",
    label: (n: any, t: Translate) => (
      <span>
        <Interpolate
          text={t(n.players ? "bell.daily_place_of" : "bell.daily_place")}
          values={{
            place: (
              <span className='font-semibold text-zinc-100'>
                {t("bell.ordinal", {
                  place: n.place,
                  suffix: placeSuffix(n.place),
                })}
              </span>
            ),
            players: (
              <span className='font-semibold text-zinc-100'>{n.players}</span>
            ),
          }}
        />
        {n.exerciseTitle && (
          <span className='mt-1 block truncate text-xs text-zinc-500'>
            {n.exerciseTitle}
          </span>
        )}
      </span>
    ),
  },
  duel_matched: {
    icon: <Swords />,
    tone: "cyan",
    label: (n: any, t: Translate) => (
      <span>
        {/* A challenge that was accepted names who said yes; a queue pairing stays anonymous. */}
        {n.opponentName ? (
          <Interpolate
            text={t("bell.duel_accepted")}
            values={{
              name: (
                <span className='font-semibold text-zinc-100'>
                  {n.opponentName}
                </span>
              ),
            }}
          />
        ) : (
          t("bell.duel_matched")
        )}
        {n.exerciseTitle && (
          <span className='mt-1 block truncate text-xs text-zinc-500'>
            {n.exerciseTitle}
          </span>
        )}
      </span>
    ),
  },
  duel_reminder: {
    icon: <Hourglass />,
    tone: "orange",
    label: (n: any, t: Translate) => (
      <span>
        {n.hoursLeft
          ? t("bell.duel_reminder_hours", { count: n.hoursLeft })
          : t("bell.duel_reminder")}
        {n.exerciseTitle && (
          <span className='mt-1 block truncate text-xs text-zinc-500'>
            {n.exerciseTitle}
          </span>
        )}
      </span>
    ),
  },
  duel_opponent_played: {
    icon: <Swords />,
    tone: "orange",
    label: (n: any, t: Translate) => (
      <span>
        {n.opponentName ? (
          <Interpolate
            text={t("bell.duel_opponent_played_named")}
            values={{
              name: (
                <span className='font-semibold text-zinc-100'>
                  {n.opponentName}
                </span>
              ),
            }}
          />
        ) : (
          t("bell.duel_opponent_played")
        )}
        {n.exerciseTitle && (
          <span className='mt-1 block truncate text-xs text-zinc-500'>
            {n.exerciseTitle}
          </span>
        )}
      </span>
    ),
  },
  // From a player: their avatar and name lead the row, this finishes the sentence.
  duel_challenge: {
    icon: <Swords />,
    tone: "cyan",
    label: (_n: any, t: Translate) => t("bell.duel_challenge"),
  },
  duel_result: {
    icon: <Swords />,
    tone: "zinc",
    label: (n: any, t: Translate) => (
      <span>
        <Interpolate
          text={t(`bell.duel_${n.duelResult ?? "void"}`)}
          values={{
            name: (
              <span className='font-semibold text-zinc-100'>
                {n.opponentName ?? "?"}
              </span>
            ),
          }}
        />
        {!!n.ratingDelta && (
          <span
            className={cn(
              "ml-1.5 font-semibold tabular-nums",
              n.ratingDelta > 0 ? "text-emerald-400" : "text-zinc-400",
            )}>
            {n.ratingDelta > 0 ? "+" : ""}
            {n.ratingDelta} ELO
          </span>
        )}
        {!!n.fameAwarded && (
          <span className='ml-1.5 inline-flex items-center gap-1 font-semibold tabular-nums text-zinc-200'>
            +{n.fameAwarded}
            <img
              src='/images/tokens/coin.png'
              alt='coin'
              className='h-3 w-3 object-contain'
            />
          </span>
        )}
      </span>
    ),
  },
  roadmap_ready: {
    icon: <MapIcon />,
    tone: "cyan",
    label: (n: any, t: Translate) => (
      <span>
        {t("bell.roadmap_ready")}
        {n.roadmapGoal ? (
          <>
            {": "}
            <span className='font-semibold text-zinc-100'>{n.roadmapGoal}</span>
          </>
        ) : null}
      </span>
    ),
  },
  feedback_reply: {
    icon: <MessageSquare className='fill-current' />,
    tone: "cyan",
    label: (n: any, t: Translate) => (
      <span>
        {t("bell.feedback_reply", { number: n.feedbackNumber ?? "" })}
        {n.feedbackTitle ? (
          <>
            {": "}
            <span className='font-semibold text-zinc-100'>
              {n.feedbackTitle}
            </span>
          </>
        ) : null}
        {n.messageSnippet && (
          <span className='mt-1 block truncate text-xs italic text-zinc-500'>
            &ldquo;{n.messageSnippet}&rdquo;
          </span>
        )}
      </span>
    ),
  },
  feedback_closed: {
    icon: <CircleCheck />,
    tone: "emerald",
    label: (n: any, t: Translate) => (
      <span>
        {t(`bell.feedback_closed_${n.closeReason ?? "completed"}`, {
          number: n.feedbackNumber ?? "",
        })}
        {n.feedbackTitle ? (
          <>
            {": "}
            <span className='font-semibold text-zinc-100'>
              {n.feedbackTitle}
            </span>
          </>
        ) : null}
        {n.tokensAwarded ? (
          <span className='mt-1 block text-xs font-semibold text-emerald-400'>
            {t("bell.feedback_tokens", { count: n.tokensAwarded })}
          </span>
        ) : null}
      </span>
    ),
  },
} satisfies Record<
  string,
  {
    icon: ReactNode;
    tone: keyof typeof toneClass;
    label: (n: any, t: Translate) => ReactNode;
  }
>;

export const NotificationsBell = () => {
  const { t } = useTranslation("notifications");
  const dateFnsLocale = useDateFnsLocale();
  const userId = useAppSelector(selectUserAuth);
  const { notifications, unreadCount, markAsRead, markAllAsRead, isLoading } =
    useAppNotifications(userId);
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const openCommunityTab = useCommunityDrawer((state) => state.openTab);

  const handleNotificationClick = (n: any) => {
    markAsRead(n.id);
    const chatTab = notificationChatTab(n);
    if (chatTab) {
      setIsOpen(false);
      openCommunityTab(chatTab);
      return;
    }
    const href = notificationHref(n);
    if (href) {
      setIsOpen(false);
      router.push(href);
    }
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant='subtle'
          size='icon-touch'
          aria-label={
            unreadCount > 0
              ? t("bell.aria_unread", { count: unreadCount })
              : t("bell.aria")
          }
          className='group data-[state=open]:bg-white/15'>
          <Bell
            className={cn(
              "text-zinc-400 transition-colors group-hover:text-white",
              "group-data-[state=open]:text-white",
            )}
          />
          {unreadCount > 0 && <CountBadge count={unreadCount} tone='alert' />}
        </Button>
      </DropdownMenuTrigger>
      {/* Portalled outside the app's theme wrapper, so it brings `dark-theme` along — without it
          the initial-avatar fill (`bg-tertiary-400`) resolves to nothing and the letter vanishes.
          The base menu's zoom scales from the centre, which on a panel this tall reads as the
          whole thing swelling; it only fades and drops in from under the bell instead. */}
      <DropdownMenuContent
        className='dark-theme w-[380px] max-w-[calc(100vw-1.5rem)] overflow-hidden p-0 data-[state=closed]:duration-base data-[state=open]:duration-base data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100'
        align='start'
        sideOffset={10}
        collisionPadding={12}>
        {/* Header */}
        <div className='flex items-center justify-between gap-3 px-4 pb-2 pt-4'>
          <div className='flex items-center gap-2'>
            <h3 className='text-sm font-semibold text-zinc-100'>
              {t("bell.title")}
            </h3>
            {unreadCount > 0 && (
              <Chip color='cyan' size='sm' className='tabular-nums'>
                {unreadCount}
              </Chip>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={(e) => {
                e.preventDefault();
                markAllAsRead();
              }}
              className='shrink-0 gap-1.5 [&_svg]:size-3.5'>
              <CheckCheck />
              {t("bell.mark_all_read")}
            </Button>
          )}
        </div>

        {/* List */}
        <div className='max-h-[60vh] overflow-y-auto [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5'>
          {isLoading ? (
            <div className='flex flex-col gap-1 p-2' aria-busy='true'>
              {[1, 2, 3].map((i) => (
                <div key={i} className='flex items-start gap-3 p-3'>
                  <Skeleton className='h-10 w-10 shrink-0 rounded-full' />
                  <div className='flex-1 space-y-2 pt-1'>
                    <Skeleton className='h-3 w-3/4' />
                    <Skeleton className='h-3 w-1/2' />
                  </div>
                </div>
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <EmptyState
              size='compact'
              mood='chill'
              className='bg-transparent'
              title={t("bell.empty_title")}
              description={t("bell.empty_body")}
            />
          ) : (
            <div className='flex flex-col gap-1 p-2'>
              {notifications.map((n) => {
                const config =
                  typeConfig[n.type as keyof typeof typeConfig] ??
                  typeConfig.reaction;
                const isSystemNotif =
                  n.type === "season_reward" ||
                  n.type === "season_start" ||
                  n.type === "roadmap_ready" ||
                  n.type === "daily_exercise_win" ||
                  n.type === "daily_exercise_place" ||
                  n.type === "duel_matched" ||
                  n.type === "duel_reminder" ||
                  n.type === "duel_opponent_played" ||
                  n.type === "duel_result" ||
                  // Legacy marketplace sales stored without a buyer fall back to
                  // the system (Store) icon; new ones show the buyer's avatar.
                  (n.type === "marketplace_sold" && !n.senderName);
                return (
                  <button
                    key={n.id}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-lg p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      n.isRead
                        ? "hover:bg-zinc-800/40"
                        : "bg-cyan-500/10 hover:bg-cyan-500/15",
                    )}
                    onClick={() => handleNotificationClick(n)}>
                    {/* Avatar or system icon + type badge */}
                    <div className='relative h-10 w-10 shrink-0'>
                      {isSystemNotif ? (
                        <div
                          className={cn(
                            "absolute inset-0 flex items-center justify-center rounded-full [&>*]:h-4 [&>*]:w-4",
                            toneClass[config.tone],
                          )}>
                          {config.icon}
                        </div>
                      ) : (
                        <>
                          <div className='absolute inset-0'>
                            <Avatar
                              name={n.senderName ?? ""}
                              avatarURL={n.senderAvatarUrl || undefined}
                              size='sm'
                            />
                          </div>
                          {n.type !== "reaction" &&
                            n.type !== "live_motivate" && (
                              // A solid disc under the tint, so the badge reads the same over any photo.
                              <div className='absolute -bottom-1 -right-1 z-10 h-5 w-5 rounded-full bg-zinc-900 ring-2 ring-zinc-900'>
                                <div
                                  className={cn(
                                    "flex h-full w-full items-center justify-center rounded-full [&>*]:h-3 [&>*]:w-3",
                                    toneClass[config.tone],
                                  )}>
                                  {config.icon}
                                </div>
                              </div>
                            )}
                        </>
                      )}
                    </div>

                    {/* Content */}
                    <div className='min-w-0 flex-1'>
                      <p
                        className={cn(
                          "text-sm leading-snug",
                          n.isRead ? "text-zinc-400" : "text-zinc-200",
                        )}>
                        {!isSystemNotif && n.senderName && (
                          <>
                            <span className='font-semibold text-zinc-100'>
                              {n.senderName}
                            </span>{" "}
                          </>
                        )}
                        {config.label(n, t)}
                      </p>
                      {n.recordingTitle &&
                        n.type !== "reaction" &&
                        n.type !== "live_motivate" && (
                          <p className='mt-1 truncate text-xs italic text-zinc-500'>
                            &ldquo;{n.recordingTitle}&rdquo;
                          </p>
                        )}
                      {(n.type === "daily_exercise_win" ||
                        n.type === "daily_exercise_place") &&
                        !!n.board?.length &&
                        n.place !== undefined && (
                          <DailyResultBoard
                            board={n.board}
                            place={n.place}
                            score={n.score}
                            t={t}
                          />
                        )}
                      {n.type === "season_reward" && (
                        <p className='mt-1 flex items-center gap-1 text-xs text-amber-400/70'>
                          <Gem className='h-3 w-3' />
                          {t("bell.season", { id: n.seasonId })}
                        </p>
                      )}
                      {(n.type === "like" || n.type === "comment") &&
                        n.recordingId && (
                          <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                            {t("bell.open_recording")}
                            <ArrowRight className='h-3 w-3' />
                          </p>
                        )}
                      {(n.type === "marketplace_sold" ||
                        n.type === "marketplace_request_filled") && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-amber-400/80'>
                          {t("bell.open_market")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {(n.type === "playlist_saved" ||
                        n.type === "playlist_liked") &&
                        n.playlistId && (
                          <p className='mt-1 flex items-center gap-1 text-xs font-medium text-emerald-400/80'>
                            {t("bell.open_playlist")}
                            <ArrowRight className='h-3 w-3' />
                          </p>
                        )}
                      {(n.type === "exercise_thanked" ||
                        n.type === "exercise_completed") && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                          {t("bell.open_library")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {n.type === "roadmap_ready" && n.roadmapId && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                          {t("bell.open_roadmap")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {n.type === "daily_exercise_win" && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-amber-400/80'>
                          {t("bell.open_arsenal")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {n.type === "daily_exercise_place" && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                          {t("bell.play_today")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {(n.type === "duel_matched" ||
                        n.type === "duel_reminder" ||
                        n.type === "duel_opponent_played" ||
                        n.type === "duel_result") && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                          {t("bell.open_duel")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      {n.type === "duel_challenge" && (
                        <p className='mt-1 flex items-center gap-1 text-xs font-medium text-cyan-400/80'>
                          {t("bell.open_challenge")}
                          <ArrowRight className='h-3 w-3' />
                        </p>
                      )}
                      <p
                        className={cn(
                          "mt-1.5 text-xs",
                          n.isRead
                            ? "text-zinc-500"
                            : "font-medium text-cyan-400",
                        )}>
                        {n.timestamp?.toDate
                          ? formatDistanceToNow(n.timestamp.toDate(), {
                              addSuffix: true,
                              locale: dateFnsLocale,
                            })
                          : t("bell.just_now")}
                      </p>
                    </div>

                    {/* Unread indicator */}
                    {!n.isRead && (
                      <div className='mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-cyan-400' />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
