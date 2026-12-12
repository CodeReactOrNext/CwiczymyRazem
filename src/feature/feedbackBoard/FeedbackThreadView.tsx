import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Skeleton } from "assets/components/ui/skeleton";
import { Textarea } from "assets/components/ui/textarea";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { EmptyState } from "components/EmptyState/EmptyState";
import { LoadingSwap } from "components/LoadingSwap/LoadingSwap";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import Avatar from "components/UI/Avatar";
import { SupportToken } from "components/UI/SupportToken";
import {
  KIND_ICON,
  KindChip,
  StatusBadge,
  useTimeAgo,
} from "feature/feedbackBoard/components/FeedbackBits";
import { FeedbackEditForm } from "feature/feedbackBoard/components/FeedbackEditForm";
import {
  FeedbackEntryCard,
  FeedbackEventRow,
} from "feature/feedbackBoard/components/FeedbackEntryCard";
import { FeedbackLikeButton } from "feature/feedbackBoard/components/FeedbackLikeButton";
import { FeedbackShareButton } from "feature/feedbackBoard/components/FeedbackShareButton";
import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_COMMENT_MAX,
  FEEDBACK_DONE_REWARD_SINCE,
  FEEDBACK_DONE_REWARD_TOKENS,
} from "feature/feedbackBoard/constants/feedbackBoard.constants";
import {
  useFeedbackThread,
  useFeedbackThreadActions,
} from "feature/feedbackBoard/hooks/useFeedbackBoard";
import { feedbackErrorCode } from "feature/feedbackBoard/services/feedbackBoard.service";
import type {
  FeedbackAuthor,
  FeedbackCloseReason,
  FeedbackThread,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import {
  FEEDBACK_CLOSE_REASONS,
  FEEDBACK_KINDS,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { feedbackLikes } from "feature/feedbackBoard/utils/feedbackPopularity";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import {
  ChevronDown,
  CircleCheck,
  Monitor,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/router";
import { useState } from "react";
import { FaDiscord } from "react-icons/fa6";
import { useAppSelector } from "store/hooks";

/** On its own page, or in the panel beside the list, where there is half the width. */
type ThreadLayout = "page" | "panel";

/**
 * The conversation and the details next to it. In the panel the details only
 * get a column of their own on a wide monitor; below that they go underneath.
 */
const THREAD_GRID: Record<ThreadLayout, string> = {
  page: "grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px]",
  panel:
    "grid items-start gap-6 [@media(min-width:1760px)]:grid-cols-[minmax(0,1fr)_220px]",
};

const DETAILS: Record<ThreadLayout, string> = {
  page: "flex flex-col gap-7 lg:sticky lg:top-6",
  panel:
    "grid grid-cols-2 gap-x-6 gap-y-7 [@media(min-width:1760px)]:sticky [@media(min-width:1760px)]:top-0 [@media(min-width:1760px)]:grid-cols-1",
};

const ThreadSkeleton = ({ layout }: { layout: ThreadLayout }) => (
  <div
    className={cn("flex flex-col", layout === "panel" ? "gap-6" : "gap-8")}
    aria-busy='true'>
    <div className='space-y-3'>
      <Skeleton className='h-8 w-2/3' />
      <Skeleton className='h-5 w-1/2' />
    </div>
    <div className={THREAD_GRID[layout]}>
      <div className='flex flex-col gap-4'>
        <Skeleton variant='block' className='h-48' />
        <Skeleton variant='block' className='h-28' />
      </div>
      <Skeleton variant='block' className='h-56' />
    </div>
  </div>
);

/**
 * The thread still pays its author for being closed as done: open, opened
 * since the reward shipped, and by somebody with an account to pay.
 */
const paysDoneReward = (thread: FeedbackThread): boolean =>
  thread.status === "open" &&
  !!thread.author.uid &&
  Date.parse(thread.createdAt) >= FEEDBACK_DONE_REWARD_SINCE;

/** Everybody who has written in the thread, once each, the author first. */
const participantsOf = (thread: FeedbackThread): FeedbackAuthor[] => {
  const seen = new Set<string>();
  return [thread.author, ...thread.entries.map((entry) => entry.author)].filter(
    (author) => {
      const key = author.uid ?? `discord:${author.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    },
  );
};

const SidebarSection = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section>
    <h2 className='text-xs font-semibold text-zinc-400'>{title}</h2>
    <div className='mt-2.5'>{children}</div>
  </section>
);

/** What `editing` holds while the opening post is open for changes; comments go by their id. */
const OPENING_POST = "opening-post";

/**
 * Replies started and not sent, by thread. Beside the list another thread is
 * one click away, and a look at it must not cost a half-written comment.
 */
const commentDrafts = new Map<number, string>();

/** The box under the timeline: write a reply, and close or reopen from the same place. */
const Composer = ({ thread }: { thread: FeedbackThread }) => {
  const { t } = useTranslation("feedback");
  const [body, setBodyState] = useState(
    () => commentDrafts.get(thread.number) ?? "",
  );
  const setBody = (next: string) => {
    setBodyState(next);
    if (next) commentDrafts.set(thread.number, next);
    else commentDrafts.delete(thread.number);
  };
  const { comment, setStatus } = useFeedbackThreadActions(thread.number);
  const busy = comment.isPending || setStatus.isPending;
  const hasText = body.trim().length > 0;

  const send = async () => {
    if (!hasText) return;
    await comment.mutateAsync(body);
    setBody("");
  };

  // GitHub's "close with comment": what is in the box goes in first.
  const changeStatus = async (
    status: "open" | "closed",
    reason?: FeedbackCloseReason,
  ) => {
    if (hasText) await send();
    await setStatus.mutateAsync({ status, reason });
  };

  const closeLabel = hasText
    ? t("board.thread.close_with_comment")
    : t("board.thread.close");

  return (
    <section className='rounded-lg bg-zinc-900/40 p-4 sm:p-5'>
      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={t("board.thread.comment_placeholder")}
        aria-label={t("board.thread.comment_placeholder")}
        maxLength={FEEDBACK_COMMENT_MAX}
        rows={4}
        className='resize-y px-4 py-3'
      />
      <div className='mt-3 flex flex-wrap items-center justify-end gap-2'>
        {thread.canClose && thread.status === "closed" && (
          <Button
            variant='ghost'
            disabled={busy}
            onClick={() => void changeStatus("open").catch(() => undefined)}>
            <RotateCcw />
            {t("board.thread.reopen")}
          </Button>
        )}

        {thread.canClose &&
          thread.status === "open" &&
          (thread.canModerate ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant='ghost' disabled={busy}>
                  <CircleCheck className='text-purple-400' />
                  {closeLabel}
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end'>
                {FEEDBACK_CLOSE_REASONS.map((reason) => (
                  <DropdownMenuItem
                    key={reason}
                    onSelect={() =>
                      void changeStatus("closed", reason).catch(() => undefined)
                    }>
                    {t(`board.thread.close_as.${reason}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant='ghost'
              disabled={busy}
              onClick={() =>
                void changeStatus("closed", "completed").catch(() => undefined)
              }>
              <CircleCheck className='text-purple-400' />
              {closeLabel}
            </Button>
          ))}

        <Button
          disabled={!hasText || busy}
          loading={comment.isPending}
          onClick={() => void send().catch(() => undefined)}>
          {t("board.thread.comment")}
        </Button>
      </div>
      {thread.discordUrl && (
        <p className='mt-3 text-xs text-zinc-400'>
          {t("board.thread.comment_discord_note")}
        </p>
      )}
    </section>
  );
};

const ThreadBody = ({
  thread,
  layout,
  onDeleted,
}: {
  thread: FeedbackThread;
  layout: ThreadLayout;
  onDeleted: () => void;
}) => {
  const { t } = useTranslation("feedback");
  const userAuth = useAppSelector(selectUserAuth);
  const timeAgo = useTimeAgo();
  const { relabel, edit, editComment, removeComment, removeThread } =
    useFeedbackThreadActions(thread.number);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState<string | null>(null);
  // One thing open for changes at a time: the opening post or a comment's id.
  const [editing, setEditing] = useState<string | null>(null);

  const participants = participantsOf(thread);
  const likes = feedbackLikes(thread);
  const KindIcon = KIND_ICON[thread.kind];

  return (
    <div
      className={cn("flex flex-col", layout === "panel" ? "gap-6" : "gap-8")}>
      <header>
        <div className='flex items-start gap-4'>
          {layout === "panel" ? (
            // The page has its own h1, and the panel's bar already has the number.
            <h2 className='min-w-0 flex-1 break-words text-xl font-semibold leading-tight text-zinc-100 2xl:text-2xl'>
              {thread.title}
            </h2>
          ) : (
            <h1 className='min-w-0 flex-1 break-words text-2xl font-semibold leading-tight text-zinc-100 sm:text-3xl'>
              {thread.title}{" "}
              <span className='font-normal text-zinc-500'>
                #{thread.number}
              </span>
            </h1>
          )}
          <div className='flex shrink-0 flex-wrap justify-end gap-2'>
            <FeedbackShareButton thread={thread} />
            <FeedbackLikeButton thread={thread} />
          </div>
        </div>
        <div className='mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-400'>
          <StatusBadge
            status={thread.status}
            closeReason={thread.closeReason}
          />
          <span>
            {t("board.thread.opened_by", {
              name: thread.author.name,
              time: timeAgo(thread.createdAt),
            })}
            {" · "}
            {t("board.thread.comment_count", { count: thread.commentCount })}
          </span>
        </div>
      </header>

      <div className={THREAD_GRID[layout]}>
        <div className='flex min-w-0 flex-col gap-4'>
          <FeedbackEntryCard
            author={thread.author}
            body={thread.body}
            createdAt={thread.createdAt}
            source='site'
            isThreadAuthor
            editedAt={thread.editedAt}
            onEdit={thread.canEdit ? () => setEditing(OPENING_POST) : undefined}
            editor={
              editing === OPENING_POST && (
                <FeedbackEditForm
                  title={thread.title}
                  body={thread.body}
                  bodyMax={FEEDBACK_BODY_MAX}
                  saving={edit.isPending}
                  onCancel={() => setEditing(null)}
                  onSave={async (next) => {
                    await edit.mutateAsync(next);
                    setEditing(null);
                  }}
                />
              )
            }
            footer={
              thread.client && (
                <span className='flex items-center gap-1.5 text-xs text-zinc-400'>
                  <Monitor className='h-3.5 w-3.5' aria-hidden />
                  {thread.client}
                </span>
              )
            }
          />

          {thread.entries.map((entry) =>
            entry.type === "comment" ? (
              <FeedbackEntryCard
                key={entry.id}
                author={entry.author}
                body={entry.body}
                createdAt={entry.createdAt}
                source={entry.source}
                isThreadAuthor={
                  !!entry.author.uid && entry.author.uid === thread.author.uid
                }
                editedAt={entry.editedAt}
                onEdit={
                  // Mirrors canEditFeedbackPost: your own, written on the site.
                  entry.source === "site" &&
                  !!userAuth &&
                  entry.author.uid === userAuth
                    ? () => setEditing(entry.id)
                    : undefined
                }
                editor={
                  editing === entry.id && (
                    <FeedbackEditForm
                      body={entry.body}
                      bodyMax={FEEDBACK_COMMENT_MAX}
                      saving={editComment.isPending}
                      onCancel={() => setEditing(null)}
                      onSave={async ({ body }) => {
                        await editComment.mutateAsync({
                          entryId: entry.id,
                          body,
                        });
                        setEditing(null);
                      }}
                    />
                  )
                }
                onDelete={
                  thread.canModerate ||
                  (!!userAuth && entry.author.uid === userAuth)
                    ? () => setCommentToDelete(entry.id)
                    : undefined
                }
              />
            ) : (
              <FeedbackEventRow key={entry.id} entry={entry} />
            ),
          )}

          <Composer thread={thread} />
        </div>

        <aside className={cn("rounded-lg bg-zinc-900/40 p-5", DETAILS[layout])}>
          <SidebarSection title={t("board.thread.label")}>
            {thread.canModerate ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant='ghost'
                    size='sm'
                    disabled={relabel.isPending}
                    aria-label={t("board.thread.change_label")}>
                    <KindIcon />
                    {t(`board.kinds.${thread.kind}.label`)}
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start'>
                  {FEEDBACK_KINDS.map((kind) => (
                    <DropdownMenuItem
                      key={kind}
                      onSelect={() => relabel.mutate(kind)}>
                      <KindChip kind={kind} />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <KindChip kind={thread.kind} />
            )}
          </SidebarSection>

          <SidebarSection
            title={t("board.thread.participants", {
              count: participants.length,
            })}>
            <div className='flex flex-wrap gap-1.5'>
              {participants.slice(0, 12).map((author) => (
                <span key={author.uid ?? author.name} title={author.name}>
                  <Avatar
                    size='xs'
                    name={author.name}
                    avatarURL={author.avatar ?? undefined}
                  />
                </span>
              ))}
            </div>
          </SidebarSection>

          {thread.likers.length > 0 && (
            <SidebarSection
              title={t("board.thread.liked_by", { count: likes })}>
              <div className='flex flex-wrap gap-1.5'>
                {thread.likers.slice(0, 24).map((liker) => (
                  <span
                    key={`${liker.source}:${liker.uid ?? liker.name}`}
                    title={
                      liker.source === "discord"
                        ? t("board.thread.liked_on_discord", {
                            name: liker.name,
                          })
                        : liker.name
                    }>
                    <Avatar
                      size='xs'
                      name={liker.name}
                      avatarURL={liker.avatar ?? undefined}
                    />
                  </span>
                ))}
              </div>
            </SidebarSection>
          )}

          {paysDoneReward(thread) && (
            <SidebarSection title={t("board.thread.reward")}>
              <p className='flex items-start gap-2 text-sm leading-relaxed text-zinc-400'>
                <SupportToken size={16} className='mt-0.5 shrink-0' />
                {t("board.thread.reward_body", {
                  count: FEEDBACK_DONE_REWARD_TOKENS,
                  name: thread.author.name,
                })}
              </p>
            </SidebarSection>
          )}

          {thread.discordUrl && (
            <SidebarSection title={t("board.thread.discord")}>
              <p className='text-sm leading-relaxed text-zinc-400'>
                {t("board.thread.discord_body")}
              </p>
              <Button asChild variant='secondary' size='sm' className='mt-3'>
                <a href={thread.discordUrl} target='_blank' rel='noreferrer'>
                  <FaDiscord size='1em' />
                  {t("board.thread.open_discord")}
                </a>
              </Button>
            </SidebarSection>
          )}

          {thread.canModerate && (
            <Button
              variant='ghost'
              size='sm'
              className='w-fit text-red-400 hover:text-red-300'
              onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              {t("board.thread.delete_thread")}
            </Button>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("board.thread.delete_thread_title", { number: thread.number })}
        description={t("board.thread.delete_thread_body")}
        confirmLabel={t("board.thread.delete_thread")}
        cancelLabel={t("cancel")}
        destructive
        loading={removeThread.isPending}
        onConfirm={async () => {
          await removeThread.mutateAsync();
          setConfirmDelete(false);
          onDeleted();
        }}
      />

      <ConfirmDialog
        open={commentToDelete !== null}
        onOpenChange={(open) => !open && setCommentToDelete(null)}
        title={t("board.thread.delete_comment_title")}
        confirmLabel={t("board.thread.delete_comment")}
        cancelLabel={t("cancel")}
        destructive
        loading={removeComment.isPending}
        onConfirm={async () => {
          if (!commentToDelete) return;
          await removeComment.mutateAsync(commentToDelete);
          setCommentToDelete(null);
        }}
      />
    </div>
  );
};

/** One thread — the report, the conversation, and its state — wherever it is shown. */
export const FeedbackThreadContent = ({
  number,
  layout,
  onDeleted,
}: {
  number: number;
  layout: ThreadLayout;
  onDeleted: () => void;
}) => {
  const { t } = useTranslation("feedback");
  const userAuth = useAppSelector(selectUserAuth);
  const {
    data: thread,
    isLoading,
    error,
  } = useFeedbackThread(number, !!userAuth);
  const notFound = feedbackErrorCode(error) === "NOT_FOUND" || number < 1;

  if (notFound) {
    return (
      <EmptyState
        title={t("board.errors.not_found")}
        description={t("board.thread.gone_body")}
      />
    );
  }
  if (error && !thread) {
    return (
      <EmptyState
        title={t("error")}
        description={t("board.thread.load_failed")}
      />
    );
  }
  return (
    <LoadingSwap
      isLoading={isLoading || !thread}
      skeleton={<ThreadSkeleton layout={layout} />}>
      {() =>
        thread && (
          // Keyed, so moving to another thread never carries an open edit along.
          <ThreadBody
            key={thread.number}
            thread={thread}
            layout={layout}
            onDeleted={onDeleted}
          />
        )
      }
    </LoadingSwap>
  );
};

/** /feedback/[number] — a thread on its own page: phones, notifications, links from Discord. */
export const FeedbackThreadView = ({ number }: { number: number }) => {
  const { t } = useTranslation("feedback");
  const router = useRouter();

  return (
    <div className={cn("flex w-full flex-col gap-6", PAGE_CONTENT)}>
      <BackLink label={t("board.all_threads")} href='/feedback' />
      <FeedbackThreadContent
        number={number}
        layout='page'
        onDeleted={() => void router.push("/feedback")}
      />
    </div>
  );
};
