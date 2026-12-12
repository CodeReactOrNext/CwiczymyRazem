import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { PART_TIER_COLORS } from "feature/arsenal/data/partDefinitions";
import { getPartRequestRemaining } from "feature/arsenal/data/partRequests";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import type { PartRequest } from "feature/arsenal/types/marketplace.types";

import { PartIcon } from "../Parts/PartIcon";
import { TierPlate } from "../TierPlate";
import { OfferRowIdentity } from "../Trader/offerRow";
import { FameCoin } from "../Workshop/FameCoin";

/** Shared by the header and every row, like the trader's price list. */
export const REQUEST_ROW_COLS =
  "xl:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem]";

interface PartRequestRowProps {
  request: PartRequest;
  isOwn: boolean;
  /** Pieces of this part and tier in the viewer's own wallet. */
  held: number;
  onSell: () => void;
  onCancel: () => void;
  isCancelling: boolean;
}

/**
 * One request as a line of the board: the part, who wants it and how many,
 * how many the viewer holds, the price a piece, and the key. The row reads like
 * the trader's counter on purpose — the same plate, the same columns — only
 * here the money flows the other way.
 */
export const PartRequestRow = ({
  request,
  isOwn,
  held,
  onSell,
  onCancel,
  isCancelling,
}: PartRequestRowProps) => {
  const labels = useArsenalLabels();
  const { t } = labels;
  const remaining = getPartRequestRemaining(request);
  const color = PART_TIER_COLORS[request.tier];

  return (
    <div
      className={cn(
        "grid grid-cols-1 items-center gap-x-6 gap-y-3 rounded-lg bg-zinc-800/30 px-4 py-3.5 transition-colors hover:bg-zinc-800/50",
        REQUEST_ROW_COLS,
      )}>
      <OfferRowIdentity
        plate={
          <TierPlate color={color} size={44}>
            <PartIcon partId={request.partId} size={28} />
          </TierPlate>
        }
        name={labels.partName(request.tier, request.partId)}
        detail={
          isOwn
            ? t("market.requests.yours", {
                filled: request.filled,
                qty: request.qty,
              })
            : t("market.requests.wants", {
                name: request.buyerName,
                n: remaining,
              })
        }
      />

      <div className='flex gap-4 text-xs tabular-nums text-zinc-400 xl:contents'>
        <span className='xl:text-sm'>
          {!isOwn && (
            <>
              <span
                className={cn(
                  "font-semibold",
                  held > 0 ? "text-emerald-300" : "text-zinc-500",
                )}>
                {held}
              </span>
              <span className='xl:hidden'> {t("trader.in_stash")}</span>
            </>
          )}
        </span>
        <span className='flex items-center gap-1.5 xl:text-sm'>
          <FameCoin size={14} />
          <span className='font-semibold text-amber-400'>
            {request.price.toLocaleString()}
          </span>
          <span className='xl:hidden'>{t("market.requests.each")}</span>
        </span>
      </div>

      <div className='flex items-center justify-end'>
        {isOwn ? (
          <Button
            variant='ghost'
            size='sm'
            className='w-full sm:w-28'
            loading={isCancelling}
            onClick={onCancel}>
            {t("market.requests.cancel")}
          </Button>
        ) : (
          <Button
            variant={held > 0 ? "default" : "ghost"}
            size='sm'
            className='w-full sm:w-28'
            disabled={held === 0}
            onClick={onSell}>
            {t("market.requests.sell")}
          </Button>
        )}
      </div>
    </div>
  );
};
