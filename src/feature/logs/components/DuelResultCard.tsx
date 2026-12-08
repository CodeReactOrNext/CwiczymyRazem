import { cn } from "assets/lib/utils";
import Avatar from "components/UI/Avatar";
import { AVATAR_SHRINK } from "feature/chat/chatLayout";
import { formatRatingDelta } from "feature/duels/utils/duelFormat";
import {
  FEED_CARD,
  FEED_OBJECT,
  FeedTime,
} from "feature/logs/components/feedCard";
import type {
  FirebaseLogsDuelPlayer,
  FirebaseLogsDuelResultInterface,
} from "feature/logs/types/logs.type";
import { useTranslation } from "hooks/useTranslation";
import { useIntlLocale } from "lib/i18n/dateLocale";
import { Interpolate } from "lib/i18n/Interpolate";
import Link from "next/link";
import { TOUCH_TARGET } from "utils/touchTarget";

const DuelName = ({
  player,
  isWinner,
  isMe,
}: {
  player: FirebaseLogsDuelPlayer;
  isWinner: boolean;
  isMe: boolean;
}) => (
  <Link
    href={`/user/${player.userId}`}
    className={cn(
      TOUCH_TARGET,
      "font-bold transition-colors hover:underline",
      isMe ? "text-cyan-300" : isWinner ? "text-white" : "text-zinc-300",
    )}>
    {player.displayName}
  </Link>
);

/**
 * A settled duel, set like a match score: the winner on the left, the loser on the right, both
 * scores between them. Nobody owns the card, so there is nothing to motivate — the two names link
 * to the players instead. On a narrow card the score drops under the text: five-digit scores need
 * more than a feed column.
 */
export const DuelResultCard = ({
  log,
  currentUserId,
}: {
  log: FirebaseLogsDuelResultInterface;
  currentUserId: string;
}) => {
  const { t } = useTranslation(["feed", "duels"]);
  const intlLocale = useIntlLocale();
  const [first, second] = log.players;
  const isDraw = log.kind === "draw";
  const delta = first.ratingAfter - first.ratingBefore;

  return (
    <div className={cn(FEED_CARD, "px-4 py-4 sm:px-6 sm:py-5")}>
      <div className='[container-type:inline-size]'>
        <div className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 sm:gap-x-4 [@container_(min-width:40rem)]:grid-cols-[auto_minmax(0,1fr)_auto_auto]'>
          <span className='flex' aria-hidden='true'>
            <Avatar
              avatarURL={first.avatar || undefined}
              name={first.displayName}
              size='sm'
              className={AVATAR_SHRINK}
            />
          </span>

          <div className='min-w-0'>
            <div className='flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5'>
              <h3 className='min-w-0 break-words text-[15px] text-zinc-400'>
                <Interpolate
                  text={t(`duels:feed.${log.kind}`)}
                  values={{
                    winner: (
                      <DuelName
                        player={first}
                        isWinner={!isDraw}
                        isMe={first.userId === currentUserId}
                      />
                    ),
                    loser: (
                      <DuelName
                        player={second}
                        isWinner={false}
                        isMe={second.userId === currentUserId}
                      />
                    ),
                  }}
                />
              </h3>
              <span className='shrink-0 text-xs text-zinc-400'>
                <FeedTime at={log.data} />
              </span>
            </div>
            <div className='mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[13px] text-zinc-400'>
              <span className={cn(FEED_OBJECT, "min-w-0 break-words text-sm sm:text-[15px]")}>
                {log.exerciseTitle}
              </span>
              {/* A friendly duel moved no rating — a "+0" would read as a result. */}
              {log.friendly ? (
                <span>{t("feed:duel_friendly_finished")}</span>
              ) : (
                !isDraw && (
                  <span className='tabular-nums'>
                    {t("feed:stat.rating")}{" "}
                    <span
                      className={cn(
                        "font-semibold",
                        delta > 0 ? "text-emerald-400" : "text-zinc-500",
                      )}>
                      {formatRatingDelta(delta)}
                    </span>
                  </span>
                )
              )}
            </div>
          </div>

          <p
            className='col-start-2 row-start-2 mt-2 flex items-baseline gap-2.5 whitespace-nowrap pt-1 font-teko text-3xl font-semibold tabular-nums leading-none [@container_(min-width:40rem)]:col-start-3 [@container_(min-width:40rem)]:row-start-1 [@container_(min-width:40rem)]:mt-0 [@container_(min-width:40rem)]:gap-3 [@container_(min-width:40rem)]:text-4xl'>
            <span className='text-white'>
              {first.bestScore.toLocaleString(intlLocale)}
            </span>
            <span className='font-normal text-zinc-600'>:</span>
            <span className={isDraw ? "text-white" : "text-zinc-500"}>
              {second.bestScore.toLocaleString(intlLocale)}
            </span>
          </p>

          <span
            className='col-start-3 row-start-1 flex [@container_(min-width:40rem)]:col-start-4'
            aria-hidden='true'>
            <Avatar
              avatarURL={second.avatar || undefined}
              name={second.displayName}
              size='sm'
              className={cn(AVATAR_SHRINK, !isDraw && "opacity-60")}
            />
          </span>
        </div>
      </div>
    </div>
  );
};
