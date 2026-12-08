import { cn } from "assets/lib/utils";
import Avatar from "components/UI/Avatar";
import {
  placeKeyClass,
  rankCardClass,
  rankScoreClass,
} from "feature/leadboard/components/rankRowStyles";
import { FEED_CARD, FeedTime } from "feature/logs/components/feedCard";
import type { FirebaseLogsTopPlayersInterface } from "feature/logs/types/logs.type";
import { useTranslation } from "hooks/useTranslation";
import { useIntlLocale, useIntlWordLocale } from "lib/i18n/dateLocale";
import Link from "next/link";

/**
 * The season's top five. One row of five when the card is wide enough for their names, otherwise
 * the list of ranking rows every small board uses — picked by the card's own width, as the same
 * feed also runs in the narrow community drawer on a desktop.
 */
export const SeasonRankingCard = ({
  log,
  currentUserId,
}: {
  log: FirebaseLogsTopPlayersInterface;
  currentUserId: string;
}) => {
  const { t } = useTranslation(["feed", "common"]);
  const intlLocale = useIntlLocale();
  const wordLocale = useIntlWordLocale();
  const { data, topPlayers, daysLeftInSeason } = log;
  const hasPlayers = Array.isArray(topPlayers) && topPlayers.length > 0;

  const seasonName = new Date(data).toLocaleDateString(wordLocale, {
    month: "long",
    year: "numeric",
  });
  const season =
    daysLeftInSeason === undefined
      ? seasonName
      : `${seasonName}, ${t("feed:highlights.days_left", { count: daysLeftInSeason })}`;

  return (
    <div className={cn(FEED_CARD, "px-4 py-4 sm:px-6 sm:py-5")}>
      <div className='flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5'>
        <h3 className='text-base font-bold text-white'>
          {t("common:logsBox.top_players")}
        </h3>
        <span className='text-xs text-zinc-400'>
          {hasPlayers ? (
            <span className='inline-block first-letter:uppercase'>{season}</span>
          ) : (
            <FeedTime at={data} />
          )}
        </span>
      </div>

      {hasPlayers ? (
        <div className='mt-3 [container-type:inline-size]'>
          <ol className='grid gap-1 [@container_(min-width:60rem)]:grid-cols-5 [@container_(min-width:60rem)]:gap-2'>
            {topPlayers.map((player, index) => {
              const place = index + 1;
              const isMe = player.uid === currentUserId;

              return (
                <li
                  key={player.uid}
                  className={rankCardClass(place, isMe, true, "bare")}>
                  <Link
                    href={`/user/${player.uid}`}
                    className='flex items-center gap-3 px-3 py-2.5 [@container_(min-width:60rem)]:px-2.5'>
                    <span
                      translate='no'
                      className={cn("h-7 w-8 text-xl", placeKeyClass(place, isMe))}>
                      {place}
                    </span>
                    <span className='flex shrink-0' aria-hidden='true'>
                      <Avatar
                        avatarURL={player.avatar || undefined}
                        name={player.displayName}
                        size='sm'
                      />
                    </span>
                    <span className='flex min-w-0 flex-1 items-center justify-between gap-3 [@container_(min-width:60rem)]:flex-col [@container_(min-width:60rem)]:items-start [@container_(min-width:60rem)]:gap-1'>
                      <span
                        translate='no'
                        title={player.displayName}
                        className={cn(
                          "min-w-0 max-w-full truncate text-sm font-bold",
                          isMe ? "text-cyan-300" : "text-white",
                        )}>
                        {player.displayName}
                      </span>
                      <span className='flex shrink-0 items-baseline gap-1'>
                        <span className={rankScoreClass(place, isMe, "compact")}>
                          {player.points.toLocaleString(intlLocale)}
                        </span>
                        <span className='text-xs text-zinc-400'>
                          {t("feed:points_short")}
                        </span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <p className='mt-2 text-sm text-zinc-400'>{t("feed:no_top_players")}</p>
      )}
    </div>
  );
};
