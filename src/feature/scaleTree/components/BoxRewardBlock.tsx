import { PRESSABLE } from "assets/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { FreeCaseIcon } from "components/Rewards/FreeCaseIcon";
import { RewardSummary } from "components/Rewards/RewardSummary";
import { PartIcon } from "feature/arsenal/components/Parts/PartIcon";
import { useClaimScaleReward, useRewardLedger } from "hooks/useRewardLedger";
import { useTranslation } from "hooks/useTranslation";
import { Check } from "lucide-react";

import { boxRewardId, getBoxReward } from "../data/scaleTreeRewards";

interface BoxRewardBlockProps {
  scaleType: string;
  /** The fret this box is anchored at — what the reward is filed under. */
  position: number;
  /** How many of the row's shapes are cleared, and how many there are. */
  done: number;
  total: number;
}

/**
 * The chest at the end of a box.
 *
 * A block rather than another polygon: everything else in the row is a shape to
 * practise, and a reward drawn as one more pentagon on the end of seven of them
 * reads as an eighth exercise. The rectangle is the row saying "this part is
 * over".
 *
 * The payout is printed on the face — the Fame and the part it pays — instead
 * of hiding behind the hover. Five of these down the right-hand edge is the
 * ladder a player climbs the tree on, and a ladder whose rungs are unlabelled
 * motivates nobody. The full breakdown still comes on the tooltip.
 */
export const BoxRewardBlock = ({
  scaleType,
  position,
  done,
  total,
}: BoxRewardBlockProps) => {
  const { t } = useTranslation("scale_tree");
  const reward = getBoxReward(scaleType, position);
  const { data: ledger } = useRewardLedger();
  const { mutate: claim, isPending } = useClaimScaleReward();

  if (!reward || total === 0) return null;

  const isClaimed =
    ledger?.scales.claimed.includes(boxRewardId(scaleType, position)) ?? false;
  const isComplete = done >= total;
  const canClaim = isComplete && !isClaimed;
  const part = reward.parts[0];
  const holdsFreeCase = reward.caseTokens > 0;

  const heading = isClaimed
    ? t("reward.collected")
    : canClaim
      ? t("reward.collect")
      : holdsFreeCase
        ? t("reward.left_final", { count: total - done })
        : t("reward.left", { count: total - done });

  const block = (
    <button
      type='button'
      onClick={canClaim ? () => claim({ scaleType, position }) : undefined}
      disabled={!canClaim || isPending}
      aria-label={heading}
      className={cn(
        "relative flex h-[52px] w-[64px] shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg transition-colors sm:h-[68px] sm:w-[92px]",
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        // A finished box turns into a gold key, the same one Arsenal opens a
        // case with: the one thing on the board that is asking to be pressed.
        canClaim
          ? cn(PRESSABLE, "cursor-pointer border-b-black/30 bg-amber-400 text-zinc-950 hover:bg-amber-300")
          : "cursor-default bg-zinc-900/60",
        isPending && "cursor-wait opacity-70",
      )}>
      {isClaimed ? (
        <Check
          size={20}
          className='relative text-emerald-400'
          strokeWidth={2.5}
        />
      ) : (
        <>
          {canClaim && (
            <span className='text-[13px] font-extrabold leading-none'>
              {t("reward.collect_short")}
            </span>
          )}
          {/* The stake, on every rung from the first visit: what this box pays,
              and on the box that finishes the tree its free case, in full
              colour. A ladder is climbed towards something visible. */}
          <span
            className={cn(
              "relative flex items-center gap-1 text-[11px] font-bold tabular-nums leading-none",
              canClaim ? "text-zinc-950/70" : "text-zinc-300",
            )}>
            <img
              src='/images/tokens/coin.png'
              alt=''
              className='h-3 w-3 object-contain'
            />
            {reward.fame}
            {canClaim && part && (
              <span className='hidden items-center gap-1 sm:flex'>
                <PartIcon partId={part.partId} size={12} className='ml-0.5' />
                {part.qty}
              </span>
            )}
            {holdsFreeCase && <FreeCaseIcon size={14} className='ml-0.5' />}
          </span>
          {!canClaim && (
            <span className='relative text-[11px] font-semibold tabular-nums leading-none text-zinc-400'>
              {done}/{total}
            </span>
          )}
        </>
      )}
    </button>
  );

  return (
    <Tooltip delayDuration={50}>
      <TooltipTrigger asChild>{block}</TooltipTrigger>
      <TooltipContent
        side='left'
        sideOffset={8}
        className='tooltip-ink z-[100] flex flex-col gap-3 p-3'>
        <span className='text-xs font-bold text-black/60'>
          {heading}
        </span>
        <RewardSummary reward={reward} size='lg' muted={isClaimed} inTooltip />
      </TooltipContent>
    </Tooltip>
  );
};
