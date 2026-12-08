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
import type { MouseEvent } from "react";

interface FeedbackThreadRowProps {
  thread: FeedbackThreadSummary;
  /** Open in the panel beside the list. */
  selected?: boolean;
  /** The list shares its width with a thread: the label and the numbers go under the title. */
  narrow?: boolean;
  /** Opens the thread beside the list. Left out, the row is a plain link to the thread's page. */
  onSelect?: (number: number) => void;
}

/** A click meant for this tab; Ctrl, Shift or the middle button still get the link. */
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

/**
 * One line of the board, as GitHub draws an issue: the state, the title and
 * its label, who opened it and when, and on the right the two numbers that
 * say how much it matters — likes (site +1s and Discord reactions) and replies.
 */
export const FeedbackThreadRow = ({
  thread,
  selected = false,
  narrow = false,
  onSelect,
}: FeedbackThreadRowProps) => {
  const { t } = useTranslation("feedback");
  const timeAgo = useTimeAgo();
  const likes = feedbackLikes(thread);

  const numbers = (
    <div
      className={cn(
        "flex shrink-0 items-center gap-4 text-sm tabular-nums text-zinc-400",
        selected && "text-zinc-300",
      )}>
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
  );

  return (
    <Link
      href={`/feedback/${thread.number}`}
      data-thread={thread.number}
      aria-current={selected || undefined}
      onClick={(event) => {
        if (!onSelect || !isPlainClick(event)) return;
        event.preventDefault();
        onSelect(thread.number);
      }}
      className={cn(
        "flex scroll-my-4 items-start gap-3 rounded-lg px-4 py-4 transition-background focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:gap-4 sm:px-5",
        selected ? "bg-zinc-700/60" : "bg-zinc-900/40 hover:bg-zinc-800/50",
      )}>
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
          {!narrow && <KindChip kind={thread.kind} />}
        </div>
        <p
          className={cn(
            "mt-1.5 text-xs text-zinc-400",
            selected && "text-zinc-300",
          )}>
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
        {narrow && (
          <div className='mt-3 flex items-center justify-between gap-3'>
            <KindChip kind={thread.kind} />
            {numbers}
          </div>
        )}
      </div>

      {!narrow && <div className='pt-0.5'>{numbers}</div>}
    </Link>
  );
};
