import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { countHeldParts } from "feature/arsenal/data/fusion";
import { MAX_OPEN_PART_REQUESTS } from "feature/arsenal/data/partRequests";
import {
  selectCurrentUserStats,
  selectUserAuth,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useAppSelector } from "store/hooks";

import { useArsenalData } from "../../hooks/useArsenalData";
import {
  useCancelPartRequest,
  useCreatePartRequest,
  useFillPartRequest,
  usePartRequests,
} from "../../hooks/usePartRequests";
import type { PartRequest } from "../../types/marketplace.types";
import { FillPartRequestDialog } from "./FillPartRequestDialog";
import { NewPartRequestDialog } from "./NewPartRequestDialog";
import { PartRequestRow, REQUEST_ROW_COLS } from "./PartRequestRow";

/**
 * The buying side of the market: players asking for parts at their own price.
 *
 * The viewer's own requests lead, so they can see what has come in; then the
 * requests they could fill from their wallet right now; then everyone else's.
 */
export const PartRequestsSection = () => {
  const { t } = useTranslation("arsenal");
  const { data: requests, isLoading } = usePartRequests();
  const { data: arsenal } = useArsenalData();
  const userId = useAppSelector(selectUserAuth);
  const fame = useAppSelector(selectCurrentUserStats)?.fame || 0;

  const [creating, setCreating] = useState(false);
  const [selling, setSelling] = useState<PartRequest | null>(null);

  const { mutate: create, isPending: isCreating } = useCreatePartRequest();
  const { mutate: fill, isPending: isFilling } = useFillPartRequest();
  const {
    mutate: cancel,
    isPending: isCancelling,
    variables: cancelVars,
  } = useCancelPartRequest();

  const wallet = arsenal?.parts ?? [];
  const heldOf = (request: PartRequest) =>
    countHeldParts(wallet, request.partId, request.tier);

  const all = requests ?? [];
  const mine = all.filter((r) => r.buyerId === userId);
  const theirs = all.filter((r) => r.buyerId !== userId);
  // Stable: within each group the board keeps its newest-first order.
  const ordered = [
    ...mine,
    ...theirs.filter((r) => heldOf(r) > 0),
    ...theirs.filter((r) => heldOf(r) === 0),
  ];
  const atLimit = mine.length >= MAX_OPEN_PART_REQUESTS;

  return (
    <section className='flex flex-col gap-5 rounded-lg bg-zinc-900/40 p-5 sm:p-6'>
      {/* The tab above already names the room, so the shelf has no title of
          its own — one line on what it is for, and the key that adds to it. */}
      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-3'>
        <p className='min-w-0 text-sm text-zinc-400'>
          {t("market.requests.subtitle")}
        </p>
        <Button
          variant='ghost'
          onClick={() => setCreating(true)}
          disabled={atLimit}>
          <Plus />
          {atLimit
            ? t("market.requests.limit", { n: MAX_OPEN_PART_REQUESTS })
            : t("market.requests.new")}
        </Button>
      </div>

      {isLoading ? (
        <div className='flex flex-col gap-1.5'>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className='h-[4.5rem] rounded-lg bg-zinc-800/50' />
          ))}
        </div>
      ) : ordered.length === 0 ? (
        <p className='text-sm text-zinc-500'>{t("market.requests.empty")}</p>
      ) : (
        <div className='flex flex-col gap-1.5'>
          <div
            className={cn(
              "hidden gap-x-6 px-4 pb-1 text-xs text-zinc-500 xl:grid",
              REQUEST_ROW_COLS,
            )}>
            <span />
            <span>{t("trader.col_in_stash")}</span>
            <span>{t("market.requests.col_each")}</span>
            <span />
          </div>
          {ordered.map((request) => (
            <PartRequestRow
              key={request.id}
              request={request}
              isOwn={request.buyerId === userId}
              held={heldOf(request)}
              onSell={() => setSelling(request)}
              onCancel={() => cancel({ requestId: request.id })}
              isCancelling={
                isCancelling && cancelVars?.requestId === request.id
              }
            />
          ))}
        </div>
      )}

      <NewPartRequestDialog
        isOpen={creating}
        currentFame={fame}
        isLoading={isCreating}
        onCancel={() => setCreating(false)}
        onConfirm={(request) =>
          create(request, { onSuccess: () => setCreating(false) })
        }
      />

      <FillPartRequestDialog
        request={selling}
        held={selling ? heldOf(selling) : 0}
        isLoading={isFilling}
        onCancel={() => setSelling(null)}
        onConfirm={(qty) => {
          if (!selling) return;
          fill(
            { requestId: selling.id, qty },
            { onSettled: () => setSelling(null) },
          );
        }}
      />
    </section>
  );
};
