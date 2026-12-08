import { cn } from "assets/lib/utils";
import { FEED_CARD, FeedTime } from "feature/logs/components/feedCard";
import type { ReactNode } from "react";

interface FeedNoticeCardProps {
  /** Stands where a player's avatar would: an icon, the searching dots. */
  tile: ReactNode;
  /** What kind of news it is, in its colour. */
  label: ReactNode;
  labelClassName?: string;
  at: string | number | Date;
  title: ReactNode;
  /** The one thing to do about it, in the column Motivate has on the other cards. */
  action?: ReactNode;
  /** Art behind the card's contents. */
  backdrop?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/**
 * A card with no player behind it — an open duel, a guild's new level, the support ask — on the
 * same columns as a player's card: tile for avatar, title on the name's left edge, key on the
 * right. The key moves under the text by the card's own width, not the screen's, because the same
 * feed also runs in the narrow community drawer on a desktop.
 */
export const FeedNoticeCard = ({
  tile,
  label,
  labelClassName,
  at,
  title,
  action,
  backdrop,
  className,
  children,
}: FeedNoticeCardProps) => (
  <div
    className={cn(
      FEED_CARD,
      "relative overflow-hidden px-4 py-4 sm:px-6 sm:py-5",
      className,
    )}>
    {backdrop}
    <div className='relative z-10 [container-type:inline-size]'>
      <div className='grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 sm:gap-x-4 [@container_(min-width:40rem)]:grid-cols-[auto_minmax(0,1fr)_auto]'>
        <span className='flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700/60 sm:h-10 sm:w-10'>
          {tile}
        </span>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400'>
            <span
              className={cn(
                "flex items-center gap-2 font-semibold",
                labelClassName,
              )}>
              {label}
            </span>
            <span>
              <FeedTime at={at} />
            </span>
          </div>
          <h3 className='mt-0.5 break-words text-[15px] font-bold leading-snug text-white sm:text-base'>
            {title}
          </h3>
        </div>
        {children && (
          <div className='mt-2 min-w-0 text-sm text-zinc-400 [grid-column:1/-1] sm:[grid-column:2/-1]'>
            {children}
          </div>
        )}
        {action && (
          <div className='mt-3 [grid-column:1/-1] sm:[grid-column:2/-1] [@container_(min-width:40rem)]:col-start-3 [@container_(min-width:40rem)]:row-start-1 [@container_(min-width:40rem)]:mt-0'>
            {action}
          </div>
        )}
      </div>
    </div>
  </div>
);
