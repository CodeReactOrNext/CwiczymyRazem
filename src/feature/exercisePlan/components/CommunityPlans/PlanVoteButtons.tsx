import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import type { PlanVote } from "feature/exercisePlan/types/planStats.types";
import { useTranslation } from "hooks/useTranslation";
import { ThumbsDown, ThumbsUp } from "lucide-react";

const OPTIONS = [
  {
    vote: "up" as const,
    Icon: ThumbsUp,
    labelKey: "community_plans.rate_up" as const,
    // Picked = green, as every picked key in the app.
    picked: "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200",
  },
  {
    vote: "down" as const,
    Icon: ThumbsDown,
    labelKey: "community_plans.rate_down" as const,
    picked: "bg-orange-500/15 text-orange-300 hover:bg-orange-500/20 hover:text-orange-200",
  },
];

interface PlanVoteButtonsProps {
  myVote: PlanVote | null;
  /** Called with the new vote; `null` when the picked key is pressed again. */
  onVote: (vote: PlanVote | null) => void;
  /** The vote being sent right now — `undefined` while nothing is. */
  pendingVote?: PlanVote | null;
  /** `large`: the summary's two labelled keys. Default: two icon keys beside the preview's numbers. */
  size?: "icon" | "large";
}

/** Thumbs up / thumbs down on a community plan. Pressing the picked one again takes the vote back. */
export const PlanVoteButtons = ({
  myVote,
  onVote,
  pendingVote,
  size = "icon",
}: PlanVoteButtonsProps) => {
  const { t } = useTranslation("practice_hub");
  const large = size === "large";
  const sending = pendingVote !== undefined;

  return (
    <div className={cn("flex", large ? "flex-wrap justify-center gap-3" : "gap-2")}>
      {OPTIONS.map(({ vote, Icon, labelKey, picked }) => {
        const isPicked = myVote === vote;
        const next = isPicked ? null : vote;
        // Only the picked key leads to null, so this marks the one that was pressed.
        const isLoading = sending && pendingVote === next;
        return (
          <Button
            key={vote}
            type='button'
            variant='ghost'
            size={large ? "xl" : "icon"}
            aria-pressed={isPicked}
            aria-label={large ? undefined : t(labelKey)}
            disabled={sending}
            loading={isLoading}
            onClick={() => onVote(next)}
            className={cn(large && "min-w-44", isPicked && picked)}>
            {!isLoading && <Icon />}
            {large && t(labelKey)}
          </Button>
        );
      })}
    </div>
  );
};
