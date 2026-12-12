import { Input } from "assets/components/ui/input";
import { cn } from "assets/lib/utils";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import {
  PART_DEFINITIONS,
  PART_TIER_COLORS,
} from "feature/arsenal/data/partDefinitions";
import {
  getPartRequestEscrow,
  getPartRequestMinPrice,
  getPartRequestPriceGuide,
  getRequestableTiers,
  getSuggestedPartRequestPrice,
  MAX_PART_REQUEST_QTY,
  PART_REQUEST_FEE,
  validatePartRequest,
} from "feature/arsenal/data/partRequests";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import type { PartId, PartTier } from "feature/arsenal/types/arsenal.types";
import { useState } from "react";

import { PartIcon } from "../Parts/PartIcon";
import { FameCoin } from "../Workshop/FameCoin";
import { QtyStepper } from "./QtyStepper";

/** Opens on the part the board was built for: the one the bench asks for most. */
const DEFAULT_PART: PartId = "enclosure";
const DEFAULT_TIER: PartTier = "Unique";
const DEFAULT_QTY = 1;

interface NewPartRequestDialogProps {
  isOpen: boolean;
  currentFame: number;
  onConfirm: (request: {
    partId: PartId;
    tier: PartTier;
    qty: number;
    price: number;
  }) => void;
  onCancel: () => void;
  isLoading: boolean;
}

/** Picks a part, a tier, how many and the price a piece — and shows what leaves the Fame counter. */
export const NewPartRequestDialog = ({
  isOpen,
  currentFame,
  onConfirm,
  onCancel,
  isLoading,
}: NewPartRequestDialogProps) => {
  const labels = useArsenalLabels();
  const { t } = labels;
  const [partId, setPartId] = useState<PartId>(DEFAULT_PART);
  const [tier, setTier] = useState<PartTier>(DEFAULT_TIER);
  const [qty, setQty] = useState(DEFAULT_QTY);
  const [price, setPrice] = useState(
    String(getSuggestedPartRequestPrice(DEFAULT_PART, DEFAULT_TIER)),
  );

  // Fresh form on every open — render-phase, as in ListItemDialog.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen && !wasOpen) {
    setWasOpen(true);
    setPartId(DEFAULT_PART);
    setTier(DEFAULT_TIER);
    setQty(DEFAULT_QTY);
    setPrice(String(getSuggestedPartRequestPrice(DEFAULT_PART, DEFAULT_TIER)));
  } else if (!isOpen && wasOpen) {
    setWasOpen(false);
  }

  const tiers = getRequestableTiers(partId);

  // A new part or tier reprices the field: the old number belonged to
  // something else, and a Unique price left on a screw is a costly slip.
  const choose = (nextPart: PartId, nextTier: PartTier) => {
    const available = getRequestableTiers(nextPart);
    const resolvedTier = available.includes(nextTier)
      ? nextTier
      : available[available.length - 1];
    setPartId(nextPart);
    setTier(resolvedTier);
    setPrice(String(getSuggestedPartRequestPrice(nextPart, resolvedTier)));
  };

  const parsed = Number(price);
  const minPrice = getPartRequestMinPrice(tier);
  const invalid = validatePartRequest({ partId, tier, qty, price: parsed });
  const escrow = invalid ? 0 : getPartRequestEscrow(qty, parsed);
  const cost = escrow + PART_REQUEST_FEE;
  const cantAfford = !invalid && cost > currentFame;
  const guide = getPartRequestPriceGuide(partId, tier);

  return (
    <ConfirmDialog
      open={isOpen}
      onOpenChange={(open) => !open && onCancel()}
      title={t("market.requests.new_title")}
      cancelLabel={t("common.cancel")}
      confirmLabel={t("market.requests.place")}
      onConfirm={() => {
        if (!invalid && !cantAfford) onConfirm({ partId, tier, qty, price: parsed });
      }}
      loading={isLoading}
      confirmDisabled={invalid !== null || cantAfford}>
      <div className='flex flex-col gap-5'>
        <div
          role='group'
          aria-label={t("market.requests.part")}
          className='grid grid-cols-5 gap-1.5'>
          {PART_DEFINITIONS.map((part) => {
            const picked = part.id === partId;
            return (
              <button
                key={part.id}
                type='button'
                aria-pressed={picked}
                aria-label={labels.part(part.id)}
                title={labels.part(part.id)}
                onClick={() => choose(part.id, tier)}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  picked
                    ? "bg-emerald-500/20"
                    : "bg-zinc-800/40 hover:bg-zinc-800/80",
                )}>
                <PartIcon partId={part.id} size={36} />
              </button>
            );
          })}
        </div>

        <div className='flex flex-col gap-2'>
          <span className='text-sm font-semibold text-zinc-100'>
            {labels.part(partId)}
          </span>
          <div
            role='group'
            aria-label={t("market.requests.tier")}
            className='flex flex-wrap gap-1.5'>
            {tiers.map((option) => {
              const picked = option === tier;
              return (
                <button
                  key={option}
                  type='button'
                  aria-pressed={picked}
                  onClick={() => choose(partId, option)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    picked
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-800/40 text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200",
                  )}>
                  <span
                    aria-hidden
                    className='h-2 w-2 rounded-sm'
                    style={{ backgroundColor: PART_TIER_COLORS[option] }}
                  />
                  {labels.partTier(option)}
                </button>
              );
            })}
          </div>
        </div>

        <div className='grid grid-cols-2 gap-4'>
          <div className='flex flex-col gap-1.5'>
            <span className='text-xs text-zinc-400'>
              {t("market.requests.quantity")}
            </span>
            <QtyStepper value={qty} max={MAX_PART_REQUEST_QTY} onChange={setQty} />
          </div>
          <div className='flex flex-col gap-1.5'>
            <label
              className='text-xs text-zinc-400'
              htmlFor='part-request-price'>
              {t("market.requests.price_each")}
            </label>
            <Input
              id='part-request-price'
              type='number'
              inputMode='numeric'
              min={minPrice}
              step={1}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
        </div>

        <p
          className={cn(
            "text-xs leading-relaxed",
            invalid === "PRICE_TOO_LOW" ? "text-red-400" : "text-zinc-500",
          )}>
          {guide.trader !== null
            ? t("market.requests.guide_trader", { price: guide.trader })
            : guide.rework !== null
              ? t("market.requests.guide_rework", { price: guide.rework })
              : null}{" "}
          {t("market.requests.minimum", { price: minPrice })}
        </p>

        <div className='flex flex-col gap-1.5 rounded-lg bg-zinc-800/40 px-4 py-3'>
          <div className='flex items-center justify-between gap-4'>
            <span className='text-sm text-zinc-400'>
              {t("market.requests.held")}
            </span>
            <span className='flex items-center gap-1.5 text-lg font-bold tabular-nums text-amber-400'>
              <FameCoin size={18} />
              {escrow.toLocaleString()}
            </span>
          </div>
          <div className='flex items-center justify-between gap-4 text-xs text-zinc-500'>
            <span>{t("market.requests.fee")}</span>
            <span className='tabular-nums'>{PART_REQUEST_FEE}</span>
          </div>
          {cantAfford && (
            <p className='text-xs text-red-400'>
              {t("market.requests.not_enough")}
            </p>
          )}
        </div>
      </div>
    </ConfirmDialog>
  );
};
