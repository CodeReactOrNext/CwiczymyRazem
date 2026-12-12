import { Skeleton } from "assets/components/ui/skeleton";
import { EmptyState } from "components/EmptyState/EmptyState";
import { isGearListingType } from "feature/arsenal/types/marketplace.types";
import {
  selectCurrentUserStats,
  selectUserAuth,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Store } from "lucide-react";
import { useRouter } from "next/router";
import { useMemo } from "react";
import { useAppSelector } from "store/hooks";

import { useArsenalData } from "../../hooks/useArsenalData";
import {
  useBuyItem,
  useCancelListing,
  useMarketplace,
} from "../../hooks/useMarketplace";
import { usePartRequests } from "../../hooks/usePartRequests";
import { buildDexLookup } from "../../utils/dex";
import { Segment, SegmentGroup } from "../SegmentedControl";
import { MarketListingCard } from "./MarketListingCard";
import { PartRequestsSection } from "./PartRequestsSection";

const ListingsGrid = () => {
  const { data: listings, isLoading } = useMarketplace();
  const { t } = useTranslation("arsenal");
  const { data: arsenal } = useArsenalData();
  const userId = useAppSelector(selectUserAuth);
  const userStats = useAppSelector(selectCurrentUserStats);
  const fame = userStats?.fame || 0;

  // Owned / Dex status per listed model — the same marks the case preview
  // wears, plus the "new for your collection" flag on anything not held.
  const dexStatusOf = useMemo(() => buildDexLookup(arsenal), [arsenal]);

  const { mutate: buy, isPending: isBuying, variables: buyVars } = useBuyItem();
  const {
    mutate: cancel,
    isPending: isCancelling,
    variables: cancelVars,
  } = useCancelListing();

  if (isLoading) {
    return (
      <div className='grid grid-cols-1 gap-4 xsm:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'>
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className='h-72 rounded-lg bg-zinc-800/50' />
        ))}
      </div>
    );
  }

  if (!listings || listings.length === 0) {
    return (
      <EmptyState icon={<Store />} title={t("market.empty")} />
    );
  }

  // One column below 500px: at two columns a phone squeezes the card so hard
  // that the badges wrap and the perk rows collide.
  return (
    <div className='grid grid-cols-1 gap-4 xsm:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'>
      {listings.map((listing) => (
        <MarketListingCard
          key={listing.id}
          listing={listing}
          isOwn={listing.sellerId === userId}
          // Mods are not part of the collection — every one of them would
          // otherwise wear a "new for your collection" badge forever.
          dexStatus={
            isGearListingType(listing.itemType)
              ? dexStatusOf(listing.itemType, listing.defId)
              : undefined
          }
          currentFame={fame}
          onBuy={() => buy({ listingId: listing.id, price: listing.price })}
          onCancel={() => cancel({ listingId: listing.id })}
          isBuying={isBuying && buyVars?.listingId === listing.id}
          isCancelling={isCancelling && cancelVars?.listingId === listing.id}
        />
      ))}
    </div>
  );
};

type MarketView = "listings" | "requests";

/** The view rides in the URL (`?tab=market&market=requests`) so a notification can open it. */
const MARKET_VIEW_PARAM = "market";

/** The quiet count after a segment's label — the same one the app's filters wear. */
const SegmentCount = ({ value }: { value: number | undefined }) =>
  value === undefined ? null : (
    <>
      {" "}
      <span className='font-medium tabular-nums text-zinc-400'>{value}</span>
    </>
  );

/**
 * Two rooms, one at a time, like the Workshop's: what players are selling, and
 * what they are asking for. Selling is the browse most visits come for, so it
 * opens first.
 */
export const MarketplaceView = () => {
  const { t } = useTranslation("arsenal");
  const router = useRouter();
  const view: MarketView =
    router.query[MARKET_VIEW_PARAM] === "requests" ? "requests" : "listings";
  const { data: listings } = useMarketplace();
  const { data: requests } = usePartRequests();

  const setView = (next: MarketView) => {
    const { [MARKET_VIEW_PARAM]: _previous, ...rest } = router.query;
    router.replace(
      {
        query:
          next === "requests" ? { ...rest, [MARKET_VIEW_PARAM]: next } : rest,
      },
      undefined,
      { shallow: true },
    );
  };

  return (
    <div className='flex flex-col gap-6'>
      <SegmentGroup aria-label={t("market.views_label")}>
        <Segment
          active={view === "listings"}
          onClick={() => setView("listings")}>
          {t("market.listings_title")}
          <SegmentCount value={listings?.length} />
        </Segment>
        <Segment
          active={view === "requests"}
          onClick={() => setView("requests")}>
          {t("market.requests.title")}
          <SegmentCount value={requests?.length} />
        </Segment>
      </SegmentGroup>

      {view === "requests" ? <PartRequestsSection /> : <ListingsGrid />}
    </div>
  );
};
