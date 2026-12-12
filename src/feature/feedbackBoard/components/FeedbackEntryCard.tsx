import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import Avatar from "components/UI/Avatar";
import { UserLink } from "components/UserLink/UserLink";
import {
  KindChip,
  LinkifiedText,
  useTimeAgo,
} from "feature/feedbackBoard/components/FeedbackBits";
import type {
  FeedbackAuthor,
  FeedbackEntry,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { useTranslation } from "hooks/useTranslation";
import {
  CircleCheck,
  CircleDot,
  CircleSlash,
  Ellipsis,
  Pencil,
  Tag,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { FaDiscord } from "react-icons/fa6";

/** Who wrote it: a profile link for a player, a plain name for somebody on Discord. */
const AuthorName = ({ author }: { author: FeedbackAuthor }) =>
  author.uid ? (
    <UserLink
      uid={author.uid}
      userName={author.name}
      avatarUrl={author.avatar}
      size='xs'
      className='min-h-0'
      nameClassName='text-sm font-semibold text-zinc-100'
    />
  ) : (
    <span className='flex min-w-0 items-center gap-2'>
      <Avatar
        size='xs'
        name={author.name}
        avatarURL={author.avatar ?? undefined}
      />
      <span className='truncate text-sm font-semibold text-zinc-100'>
        {author.name}
      </span>
    </span>
  );

interface FeedbackEntryCardProps {
  author: FeedbackAuthor;
  body: string;
  createdAt: string;
  source: "site" | "discord";
  /** Written by whoever opened the thread — GitHub's "Author" tag. */
  isThreadAuthor: boolean;
  /** Set once its author changed it: an "edited" mark beside the time. */
  editedAt?: string | null;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Shown in place of the text while it is being edited. */
  editor?: ReactNode;
  /** Under the opening post: where the app was running. */
  footer?: ReactNode;
}

/** The opening post or a comment: who, when, what they wrote. */
export const FeedbackEntryCard = ({
  author,
  body,
  createdAt,
  source,
  isThreadAuthor,
  editedAt,
  onEdit,
  onDelete,
  editor,
  footer,
}: FeedbackEntryCardProps) => {
  const { t } = useTranslation("feedback");
  const timeAgo = useTimeAgo();
  const hasMenu = !editor && (!!onEdit || !!onDelete);

  return (
    <article className='rounded-lg bg-zinc-900/40 p-4 sm:p-5'>
      <header className='flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1'>
        <AuthorName author={author} />
        {author.isOwner && (
          <Chip size='sm' color='cyan'>
            {t("board.badges.developer")}
          </Chip>
        )}
        {isThreadAuthor && !author.isOwner && (
          <Chip size='sm' color='gray'>
            {t("board.badges.author")}
          </Chip>
        )}
        {source === "discord" && (
          <span className='flex items-center gap-1 text-xs text-zinc-400'>
            <FaDiscord size='1em' aria-hidden />
            {t("board.badges.via_discord")}
          </span>
        )}
        <time dateTime={createdAt} className='text-xs text-zinc-400'>
          {timeAgo(createdAt)}
        </time>
        {editedAt && (
          <span
            className='text-xs text-zinc-400'
            title={t("board.thread.edited_at", { time: timeAgo(editedAt) })}>
            {t("board.thread.edited")}
          </span>
        )}

        {hasMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant='ghost'
                size='icon-sm'
                className='ml-auto'
                aria-label={t("board.thread.more")}>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {onEdit && (
                <DropdownMenuItem onSelect={onEdit} className='gap-2'>
                  <Pencil className='h-4 w-4' />
                  {t("board.thread.edit")}
                </DropdownMenuItem>
              )}
              {onDelete && (
                <DropdownMenuItem
                  onSelect={onDelete}
                  className='gap-2 text-red-400 focus:text-red-300'>
                  <Trash2 className='h-4 w-4' />
                  {t("board.thread.delete_comment")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {editor || <LinkifiedText text={body} className='mt-3' />}

      {footer && (
        <div className='mt-5 flex flex-wrap items-center gap-3'>{footer}</div>
      )}
    </article>
  );
};

/** A status change in the timeline: one quiet line, no card — it is not something anyone wrote. */
export const FeedbackEventRow = ({ entry }: { entry: FeedbackEntry }) => {
  const { t } = useTranslation("feedback");
  const timeAgo = useTimeAgo();

  const icon =
    entry.type === "reopened" ? (
      <CircleDot className='h-4 w-4 text-emerald-400' />
    ) : entry.type === "relabeled" ? (
      <Tag className='h-4 w-4 text-zinc-400' />
    ) : entry.closeReason === "completed" || !entry.closeReason ? (
      <CircleCheck className='h-4 w-4 text-purple-400' />
    ) : (
      <CircleSlash className='h-4 w-4 text-zinc-400' />
    );

  const text =
    entry.type === "reopened"
      ? t("board.events.reopened")
      : entry.type === "relabeled"
        ? t("board.events.relabeled")
        : t(`board.events.closed_${entry.closeReason ?? "completed"}`);

  return (
    <div className='flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-1 text-sm text-zinc-400 sm:px-5'>
      <span
        className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800/60'
        aria-hidden>
        {icon}
      </span>
      <span className='font-semibold text-zinc-200'>{entry.author.name}</span>
      <span>{text}</span>
      {entry.type === "relabeled" && entry.kind && (
        <KindChip kind={entry.kind} />
      )}
      <time dateTime={entry.createdAt} className='text-xs'>
        {timeAgo(entry.createdAt)}
      </time>
    </div>
  );
};
