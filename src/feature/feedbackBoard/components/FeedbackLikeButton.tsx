import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useFeedbackVote } from "feature/feedbackBoard/hooks/useFeedbackBoard";
import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";
import { feedbackLikes } from "feature/feedbackBoard/utils/feedbackPopularity";
import { useTranslation } from "hooks/useTranslation";
import { ThumbsUp } from "lucide-react";

interface FeedbackLikeButtonProps {
  thread: Pick<
    FeedbackThreadSummary,
    "number" | "voteCount" | "discordLikeCount" | "commentCount" | "hasMyVote"
  >;
  /** On a list row: the thumb and the number, no word. */
  compact?: boolean;
  className?: string;
}

/**
 * "Me too" on a thread: a key next to its title and on its row in the list,
 * so nobody has to read down to the end of the post to find it. Green once it
 * is yours.
 */
export const FeedbackLikeButton = ({
  thread,
  compact = false,
  className,
}: FeedbackLikeButtonProps) => {
  const { t } = useTranslation("feedback");
  const vote = useFeedbackVote();
  const likes = feedbackLikes(thread);

  return (
    <Button
      variant='ghost'
      size={compact ? "sm" : "default"}
      aria-pressed={thread.hasMyVote}
      // The row shows only a number: say what the key does and what it counts.
      aria-label={
        compact
          ? `${t("board.thread.like")}, ${t("board.row.votes", { count: likes })}`
          : undefined
      }
      loading={vote.isPending}
      onClick={() => vote.mutate(thread.number)}
      className={cn(
        "shrink-0 gap-1.5 tabular-nums",
        thread.hasMyVote &&
          "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200",
        className,
      )}>
      {!vote.isPending && <ThumbsUp />}
      {compact ? (
        likes > 0 && likes
      ) : (
        <>
          {t("board.thread.like")}
          {likes > 0 && (
            <>
              <span aria-hidden className='opacity-50'>
                ·
              </span>
              {likes}
            </>
          )}
        </>
      )}
    </Button>
  );
};
