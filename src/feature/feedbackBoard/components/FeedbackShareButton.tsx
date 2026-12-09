import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import type { FeedbackThreadSummary } from "feature/feedbackBoard/types/feedbackBoard.types";
import { useCommunityDrawer } from "feature/logsBox/hooks/useCommunityDrawer";
import { useTranslation } from "hooks/useTranslation";
import { MessageSquareShare } from "lucide-react";

interface FeedbackShareButtonProps {
  thread: Pick<FeedbackThreadSummary, "number" | "title" | "kind" | "status">;
  className?: string;
}

/**
 * Drops the thread into the global chat as a card: the community drawer opens
 * on Chat with the card already in the composer, waiting for a line about it.
 */
export const FeedbackShareButton = ({
  thread,
  className,
}: FeedbackShareButtonProps) => {
  const { t } = useTranslation("feedback");

  return (
    <Button
      variant='ghost'
      onClick={() =>
        useCommunityDrawer.getState().shareToChat({
          kind: "feedback",
          number: thread.number,
          title: thread.title,
          label: thread.kind,
          status: thread.status,
        })
      }
      // A phone has room next to the title for the icon only.
      aria-label={t("board.thread.share_to_chat")}
      className={cn("shrink-0", className)}>
      <MessageSquareShare />
      <span className='hidden sm:inline'>
        {t("board.thread.share_to_chat")}
      </span>
    </Button>
  );
};
