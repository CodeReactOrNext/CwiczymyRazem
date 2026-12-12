import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { getPartRequestRemaining } from "feature/arsenal/data/partRequests";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import type { PartRequest } from "feature/arsenal/types/marketplace.types";
import { useState } from "react";

import { FameCoin } from "../Workshop/FameCoin";
import { QtyStepper } from "./QtyStepper";

interface FillPartRequestDialogProps {
  /** The request being sold into; `null` keeps the dialog closed. */
  request: PartRequest | null;
  held: number;
  onConfirm: (qty: number) => void;
  onCancel: () => void;
  isLoading: boolean;
}

/**
 * Confirms a sale into somebody's request. A Unique part is worth weeks of
 * play, so it never leaves the wallet on one click from a list.
 */
export const FillPartRequestDialog = ({
  request,
  held,
  onConfirm,
  onCancel,
  isLoading,
}: FillPartRequestDialogProps) => {
  const labels = useArsenalLabels();
  const { t } = labels;
  const [qty, setQty] = useState(1);
  // Back to one piece each time a request is picked — render-phase, as in
  // ListItemDialog, rather than an effect.
  const [shownId, setShownId] = useState<string | null>(null);
  const requestId = request?.id ?? null;
  if (requestId !== shownId) {
    setShownId(requestId);
    setQty(1);
  }

  const max = request
    ? Math.max(1, Math.min(held, getPartRequestRemaining(request)))
    : 1;
  const amount = Math.min(qty, max);
  const total = request ? request.price * amount : 0;

  return (
    <ConfirmDialog
      open={request !== null}
      onOpenChange={(open) => !open && onCancel()}
      title={
        request
          ? t("market.requests.sell_title", {
              part: labels.partName(request.tier, request.partId),
            })
          : ""
      }
      description={
        request
          ? t("market.requests.sell_body", {
              name: request.buyerName,
              price: request.price.toLocaleString(),
            })
          : undefined
      }
      cancelLabel={t("common.cancel")}
      confirmLabel={t("market.requests.sell_confirm", { n: amount })}
      onConfirm={() => onConfirm(amount)}
      loading={isLoading}>
      <div className='flex flex-col gap-4'>
        {max > 1 && (
          <div className='flex items-center justify-between gap-4'>
            <span className='text-sm text-zinc-400'>
              {t("market.requests.how_many")}
            </span>
            <QtyStepper value={amount} max={max} onChange={setQty} />
          </div>
        )}
        <div className='flex items-center justify-between gap-4 rounded-lg bg-zinc-800/40 px-4 py-3'>
          <span className='text-sm text-zinc-400'>
            {t("market.requests.you_get")}
          </span>
          <span className='flex items-center gap-1.5 text-lg font-bold tabular-nums text-amber-400'>
            <FameCoin size={18} />
            {total.toLocaleString()}
          </span>
        </div>
      </div>
    </ConfirmDialog>
  );
};
