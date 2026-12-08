import { Card } from "assets/components/ui/card";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { tabNavListClass } from "components/PageTabs/tabNav";
import { firebaseGetLogsStream } from "feature/logs/services/getLogsStream.service";
import { firebaseGetPinnedDonationsStream } from "feature/logs/services/getPinnedDonationsStream.service";
import type { AnyFirebaseLog } from "feature/logs/utils/groupConsecutiveLogs";
import { mergePinnedDonations } from "feature/logs/utils/pinnedDonations";
import { selectUserAuth } from "feature/user/store/userSlice";
import LogsBoxLayout from "layouts/LogsBoxLayout";
import {
  panelHeightClass,
  panelSurfaceClass,
} from "layouts/LogsBoxLayout/logsBoxPanel";
import { useEffect, useMemo, useState } from "react";
import { useAppSelector } from "store/hooks";

/** On a feed card the usual placeholder tone is the card's own shade. */
const CARD_LINE = "bg-zinc-700/50";

/** A player's card before it arrives: the same box, padding and rows as the real one. */
const SkeletonLogRow = () => (
  <div className='feed-card my-4 rounded-[14px] px-4 py-4 sm:px-6 sm:py-5'>
    <div className='flex min-h-11 items-center gap-3 sm:gap-4'>
      <Skeleton
        className={cn(
          CARD_LINE,
          "h-8 w-8 shrink-0 rounded-full sm:h-10 sm:w-10",
        )}
      />
      <Skeleton className={cn(CARD_LINE, "h-3.5 w-28")} />
      <Skeleton
        className={cn(
          CARD_LINE,
          "ml-auto h-11 w-16 shrink-0 rounded-lg sm:w-[146px]",
        )}
      />
    </div>
    <div className='mt-3 sm:pl-14'>
      <Skeleton className={cn(CARD_LINE, "h-4 w-64 max-w-full")} />
      <div className='mt-3 flex gap-10'>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className={cn(CARD_LINE, "h-8 w-[60px]")} />
        ))}
      </div>
    </div>
  </div>
);

export const LogsBoxSkeleton = ({
  className = "",
  contained = false,
}: {
  className?: string;
  contained?: boolean;
}) => (
  <Card
    // Same box the loaded panel gets, so the feed doesn't jump when it arrives.
    className={cn(
      "relative m-auto flex w-full min-w-0 flex-col rounded-lg text-xs leading-5 md:mt-0 lg:text-sm",
      panelHeightClass({ tab: "logs", hasOwnHeight: className.includes("h-") }),
      panelSurfaceClass(contained),
      className,
    )}>
    {/* Tab bar */}
    <div className={cn(tabNavListClass, "mb-4 shrink-0")}>
      {Array.from({ length: contained ? 3 : 4 }).map((_, i) => (
        <span key={i} className='flex min-h-11 items-center px-2.5 sm:px-4'>
          <Skeleton className='h-4 w-14 sm:w-20' />
        </span>
      ))}
    </div>

    {/* Rows */}
    <div className='mb-2 min-h-0 flex-1 overflow-hidden' aria-busy='true'>
      {Array.from({ length: 5 }).map((_, i) => (
        <SkeletonLogRow key={i} />
      ))}
    </div>
  </Card>
);

const LOGS_PAGE_SIZE = 20;

interface LogsBoxViewProps {
  className?: string;
  /** Fills a box it doesn't own and scrolls inside it — see `LogsBoxLayout`. */
  contained?: boolean;
}

// What the feed last showed, kept for the lifetime of the tab. The feed is
// unmounted with every page change, and the stream needs a round trip before
// its first answer — without this, each return to Home redrew the skeleton
// over a list the player was reading a moment ago.
const lastFeed: {
  uid: string | null;
  logs: AnyFirebaseLog[] | null;
  pinned: AnyFirebaseLog[];
} = { uid: null, logs: null, pinned: [] };

const LogsBoxView = ({ className, contained = false }: LogsBoxViewProps) => {
  const currentUserId = useAppSelector(selectUserAuth);
  const hasLastFeed = !!currentUserId && lastFeed.uid === currentUserId;

  const [logs, setLogs] = useState<AnyFirebaseLog[] | null>(() =>
    hasLastFeed ? lastFeed.logs : null,
  );
  const [pinnedDonations, setPinnedDonations] = useState<AnyFirebaseLog[]>(
    () => (hasLastFeed ? lastFeed.pinned : []),
  );
  const [logsLimit, setLogsLimit] = useState(LOGS_PAGE_SIZE);
  const [hasLoadedMore, setHasLoadedMore] = useState(false);

  useEffect(() => {
    const unsubscribe = firebaseGetLogsStream((logsData) => {
      // Only the first page is kept: a return visit opens on the first page too.
      if (logsLimit === LOGS_PAGE_SIZE) {
        lastFeed.uid = currentUserId;
        lastFeed.logs = logsData;
      }
      return setLogs(logsData);
    }, logsLimit);

    return () => unsubscribe();
  }, [logsLimit, currentUserId]);

  // Streamed apart from the page above: a donation is meant to hold the top of the feed for 24
  // hours, which it can't do once the newest-20 window has scrolled past it.
  useEffect(() => {
    const unsubscribe = firebaseGetPinnedDonationsStream((donations) => {
      lastFeed.pinned = donations;
      setPinnedDonations(donations);
    });

    return () => unsubscribe();
  }, []);

  // Firestore doesn't return a total count — if we got a full page, assume there's more below
  // the window. The feed needs this on its own, and not just as "is the button showing": the
  // window keeps cutting its last group in half long after "Show more" has bowed out. Read off
  // the page alone, so the donations spliced in below can't be mistaken for a fuller window.
  const hasOlderLogs = (logs?.length ?? 0) >= logsLimit;

  // Only offer "Show more" once — after that the button disappears even if more logs remain.
  const hasMoreLogs = !hasLoadedMore && hasOlderLogs;

  // The separately-streamed donations are spliced back in here — without this the feed can only
  // pin what its own newest-20 window still happens to carry, and the card drops off the top
  // within the hour.
  const feedLogs = useMemo(
    () => (logs ? mergePinnedDonations(logs, pinnedDonations) : null),
    [logs, pinnedDonations],
  );

  return feedLogs && currentUserId ? (
    <LogsBoxLayout
      logs={feedLogs}
      currentUserId={currentUserId}
      className={className}
      hasOlderLogs={hasOlderLogs}
      hasMoreLogs={hasMoreLogs}
      contained={contained}
      onLoadMoreLogs={() => {
        setHasLoadedMore(true);
        setLogsLimit((prev) => prev + LOGS_PAGE_SIZE);
      }}
    />
  ) : (
    <LogsBoxSkeleton className={className} contained={contained} />
  );
};

export default LogsBoxView;
