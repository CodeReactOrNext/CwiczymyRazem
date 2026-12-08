import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { FeedbackThreadContent } from "feature/feedbackBoard/FeedbackThreadView";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import { Maximize2, X } from "lucide-react";
import Link from "next/link";

/**
 * A thread open beside the list, the way GitLab does it: the list stays where
 * it was, and the next thread is one click away. Follows the page down a long
 * list and scrolls on its own, so a long thread never moves the list.
 */
export const FeedbackThreadPanel = ({
  number,
  onClose,
}: {
  number: number;
  onClose: () => void;
}) => {
  const { t } = useTranslation("feedback");
  const { isElectron } = useElectronWindowControls();

  return (
    <section
      aria-label={`#${number}`}
      className={cn(
        "sticky top-4 flex min-w-0 flex-col gap-3",
        // The desktop app's title bar takes 2.5rem off the shell.
        isElectron
          ? "max-h-[calc(100dvh-4.5rem)]"
          : "max-h-[calc(100dvh-2rem)]",
      )}>
      <div className='flex shrink-0 items-center gap-2'>
        <span className='mr-auto text-sm font-semibold tabular-nums text-zinc-400'>
          #{number}
        </span>
        <Button asChild variant='ghost' size='icon-sm'>
          <Link
            href={`/feedback/${number}`}
            aria-label={t("board.thread.open_page")}>
            <Maximize2 />
          </Link>
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t("board.thread.close_panel")}
          onClick={onClose}>
          <X />
        </Button>
      </div>

      {/* Keyed, so the next thread starts at its top. The negative margins make
          room for focus rings on the left and the scrollbar on the right, and
          keep the cards in line with the buttons above. */}
      <div
        key={number}
        className='-ml-1 -mr-3 min-h-0 overflow-y-auto pb-1 pl-1 pr-1.5 [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:border-0 [&::-webkit-scrollbar-thumb]:bg-zinc-700 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5'>
        <FeedbackThreadContent
          number={number}
          layout='panel'
          onDeleted={onClose}
        />
      </div>
    </section>
  );
};
