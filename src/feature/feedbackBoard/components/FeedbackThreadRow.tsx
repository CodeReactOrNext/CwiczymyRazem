import { cn } from "assets/lib/utils";
import {
  KindChip,
  StatusIcon,
  useTimeAgo,
} from "feature/feedbackBoard/components/FeedbackBits";
import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";
import { feedbackLikes } from "feature/feedbackBoard/utils/feedbackPopularity";
import { useTranslation } from "hooks/useTranslation";
import { MessageSquare, ThumbsUp } from "lucide-react";
import Link from "next/link";

/**
 * One line of the board, as GitHub draws an issue: the state, the title and
 * its label, who opened it and when, and on the right the two numbers that
 * say how much it matters — likes (site +1s and Discord reactions) and replies.
 */
export const FeedbackThreadRow = ({
  thread,
}: {
  thread: FeedbackThreadSummary;
}) => {
  const { t } = useTranslation("feedback");
  const timeAgo = useTimeAgo();
  const likes = feedbackLikes(thread);

  return (
    <Link
      href={`/feedback/${thread.number}`}
      className='flex items-start gap-3 rounded-lg bg-zinc-900/40 px-4 py-4 transition-background focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-zinc-800/50 sm:gap-4 sm:px-5'>
      <StatusIcon
        status={thread.status}
        closeReason={thread.closeReason}
        className='mt-0.5'
      />

      <div className='min-w-0 flex-1'>
        <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1.5'>
          <span className='min-w-0 break-words text-[15px] font-semibold leading-snug text-zinc-100'>
            {thread.title}
          </span>
          <KindChip kind={thread.kind} />
        </div>
        <p className='mt-1.5 text-xs text-zinc-400'>
          {thread.status === "open"
            ? t("board.row.opened", {
                number: thread.number,
                time: timeAgo(thread.createdAt),
                name: thread.author.name,
              })
            : t("board.row.closed", {
                number: thread.number,
                time: timeAgo(thread.updatedAt),
                name: thread.author.name,
              })}
        </p>
      </div>

      <div className='flex shrink-0 items-center gap-4 pt-0.5 text-sm tabular-nums text-zinc-400'>
        {likes > 0 && (
          <span
            className={cn(
              "flex items-center gap-1.5",
              thread.hasMyVote && "text-emerald-400",
            )}
            aria-label={t("board.row.votes", { count: likes })}>
            <ThumbsUp className='h-4 w-4' aria-hidden />
            {likes}
          </span>
        )}
        {thread.commentCount > 0 && (
          <span
            className='flex items-center gap-1.5'
            aria-label={t("board.row.comments", {
              count: thread.commentCount,
            })}>
            <MessageSquare className='h-4 w-4' aria-hidden />
            {thread.commentCount}
          </span>
        )}
      </div>
    </Link>
  );
};
