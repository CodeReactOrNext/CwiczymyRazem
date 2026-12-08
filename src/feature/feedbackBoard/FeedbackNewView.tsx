import { Button } from "assets/components/ui/button";
import { Input } from "assets/components/ui/input";
import { Textarea } from "assets/components/ui/textarea";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import { SupportToken } from "components/UI/SupportToken";
import { KIND_ICON } from "feature/feedbackBoard/components/FeedbackBits";
import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_DONE_REWARD_TOKENS,
  FEEDBACK_TITLE_MAX,
} from "feature/feedbackBoard/constants/feedbackBoard.constants";
import {
  useCreateFeedbackThread,
  useFeedbackBoard,
} from "feature/feedbackBoard/hooks/useFeedbackBoard";
import type { FeedbackKind } from "feature/feedbackBoard/types/feedbackBoard.types";
import { FEEDBACK_KINDS } from "feature/feedbackBoard/types/feedbackBoard.types";
import {
  describeClient,
  findSimilarThreads,
} from "feature/feedbackBoard/utils/feedbackText";
import { selectUserAuth, selectUserName } from "feature/user/store/userSlice";
import { useDesktopAppVersion } from "hooks/useDesktopAppVersion";
import { useTranslation } from "hooks/useTranslation";
import { CircleDot, Monitor } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState } from "react";
import { FaDiscord } from "react-icons/fa6";
import { useAppSelector } from "store/hooks";

const isKind = (value: unknown): value is FeedbackKind =>
  FEEDBACK_KINDS.includes(value as FeedbackKind);

/** A counter that only shows up once it matters. */
const LengthHint = ({ length, max }: { length: number; max: number }) =>
  length > max * 0.8 ? (
    <span
      className={cn(
        "text-xs tabular-nums",
        length >= max ? "text-red-400" : "text-zinc-400",
      )}>
      {length}/{max}
    </span>
  ) : null;

/**
 * /feedback/new — GitHub's "new issue": pick what it is, give it a title,
 * describe it. Each label brings its own prompt, so a bug report arrives with
 * the steps that make it reproducible.
 */
export const FeedbackNewView = () => {
  const { t } = useTranslation("feedback");
  const router = useRouter();
  const userAuth = useAppSelector(selectUserAuth);
  const userName = useAppSelector(selectUserName);
  const desktopVersion = useDesktopAppVersion();

  const [kind, setKind] = useState<FeedbackKind>(() =>
    isKind(router.query.kind) ? router.query.kind : "bug",
  );
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const create = useCreateFeedbackThread();

  // Open threads are what a duplicate would be of; the list is usually cached already.
  const { data: openBoard } = useFeedbackBoard("open", !!userAuth);
  const similar = useMemo(
    () => findSimilarThreads(title, openBoard?.threads ?? []),
    [title, openBoard],
  );

  const client = useMemo(
    () =>
      typeof navigator === "undefined"
        ? null
        : describeClient(navigator.userAgent, desktopVersion ?? null),
    [desktopVersion],
  );

  const canSubmit =
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    title.length <= FEEDBACK_TITLE_MAX &&
    body.length <= FEEDBACK_BODY_MAX;

  const submit = async () => {
    if (!canSubmit) return;
    const { number } = await create.mutateAsync({
      kind,
      title: title.trim(),
      body: body.trim(),
      // Where the app runs matters for a bug; for a question or an idea it is noise.
      client: kind === "bug" ? client : null,
    });
    void router.push(`/feedback/${number}`);
  };

  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-3xl flex-col gap-6",
        PAGE_CONTENT,
      )}>
      <BackLink label={t("board.all_threads")} href='/feedback' />

      <div>
        <h1 className='text-2xl font-semibold text-zinc-100 sm:text-3xl'>
          {t("board.new.title")}
        </h1>
        <p className='mt-2 text-base leading-relaxed text-zinc-400'>
          {t("board.new.subtitle")}
        </p>
        <p className='mt-3 flex items-start gap-2 text-sm leading-relaxed text-zinc-300'>
          <SupportToken size={16} className='mt-0.5 shrink-0' />
          {t("board.new.reward_note", { count: FEEDBACK_DONE_REWARD_TOKENS })}
        </p>
      </div>

      <form
        className='flex flex-col gap-7 rounded-lg bg-zinc-900/40 p-5 sm:p-7'
        onSubmit={(event) => {
          event.preventDefault();
          void submit().catch(() => undefined);
        }}>
        <fieldset>
          <legend className='text-sm font-semibold text-zinc-200'>
            {t("board.new.kind")}
          </legend>
          <div className='mt-3 flex flex-wrap gap-2'>
            {FEEDBACK_KINDS.map((option) => {
              const Icon = KIND_ICON[option];
              const active = option === kind;
              return (
                <button
                  key={option}
                  type='button'
                  aria-pressed={active}
                  onClick={() => setKind(option)}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-lg border-b-[3px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    active
                      ? "border-b-emerald-900/60 bg-emerald-500/15 text-emerald-300"
                      : "border-b-black/30 bg-zinc-800/60 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100",
                  )}>
                  <Icon className='h-4 w-4' aria-hidden />
                  {t(`board.kinds.${option}.label`)}
                </button>
              );
            })}
          </div>
          <p className='mt-3 text-sm text-zinc-400'>
            {t(`board.kinds.${kind}.description`)}
          </p>
        </fieldset>

        <div className='flex flex-col gap-2'>
          <div className='flex items-baseline justify-between gap-3'>
            <label
              htmlFor='feedback-title'
              className='text-sm font-semibold text-zinc-200'>
              {t("board.new.title_label")}
            </label>
            <LengthHint length={title.length} max={FEEDBACK_TITLE_MAX} />
          </div>
          <Input
            id='feedback-title'
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t(`board.kinds.${kind}.title_placeholder`)}
            maxLength={FEEDBACK_TITLE_MAX}
            autoComplete='off'
            className='h-11 text-[15px]'
          />

          {similar.length > 0 && (
            <div className='mt-2 flex flex-col gap-1.5'>
              <p className='text-xs text-zinc-400'>{t("board.new.similar")}</p>
              {similar.map((thread) => (
                <Link
                  key={thread.number}
                  href={`/feedback/${thread.number}`}
                  target='_blank'
                  className='flex w-fit max-w-full items-center gap-2 text-sm text-zinc-200 transition-colors hover:text-cyan-300'>
                  <CircleDot
                    className='h-3.5 w-3.5 shrink-0 text-emerald-400'
                    aria-hidden
                  />
                  <span className='truncate'>{thread.title}</span>
                  <span className='shrink-0 text-zinc-500'>
                    #{thread.number}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className='flex flex-col gap-2'>
          <div className='flex items-baseline justify-between gap-3'>
            <label
              htmlFor='feedback-body'
              className='text-sm font-semibold text-zinc-200'>
              {t("board.new.body_label")}
            </label>
            <LengthHint length={body.length} max={FEEDBACK_BODY_MAX} />
          </div>
          <Textarea
            id='feedback-body'
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t(`board.kinds.${kind}.body_placeholder`)}
            maxLength={FEEDBACK_BODY_MAX}
            rows={9}
            className='resize-y px-4 py-3 text-[15px] leading-relaxed'
          />
          {kind === "bug" && client && (
            <p className='mt-1 flex items-center gap-1.5 text-xs text-zinc-400'>
              <Monitor className='h-3.5 w-3.5' aria-hidden />
              {t("board.new.client_note", { client })}
            </p>
          )}
        </div>

        <div className='flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between'>
          <p className='flex items-start gap-2 text-xs leading-relaxed text-zinc-400 sm:max-w-sm'>
            <FaDiscord size='1.1em' className='mt-px shrink-0' aria-hidden />
            {t("board.new.public_note", { name: userName ?? t("anonymous") })}
          </p>
          <Button
            type='submit'
            size='lg'
            disabled={!canSubmit}
            loading={create.isPending}>
            {t("board.new.submit")}
          </Button>
        </div>
      </form>
    </div>
  );
};
