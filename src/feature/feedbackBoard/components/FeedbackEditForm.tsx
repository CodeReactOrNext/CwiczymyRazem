import { Button } from "assets/components/ui/button";
import { Input } from "assets/components/ui/input";
import { Textarea } from "assets/components/ui/textarea";
import { LengthHint } from "feature/feedbackBoard/components/FeedbackBits";
import { FEEDBACK_TITLE_MAX } from "feature/feedbackBoard/constants/feedbackBoard.constants";
import { useTranslation } from "hooks/useTranslation";
import { useEffect, useId, useRef, useState } from "react";

interface FeedbackEditFormProps {
  /** The thread's title, when the opening post is edited; a comment has none. */
  title?: string;
  body: string;
  bodyMax: number;
  saving: boolean;
  onCancel: () => void;
  /** Rejects when the save failed: the form stays open with the text in it. */
  onSave: (next: { title: string; body: string }) => Promise<unknown>;
}

/**
 * The opening post or a comment, open for changes in its own card. Starts
 * with the cursor at the end of the text, where a clarification goes.
 */
export const FeedbackEditForm = ({
  title: savedTitle,
  body: savedBody,
  bodyMax,
  saving,
  onCancel,
  onSave,
}: FeedbackEditFormProps) => {
  const { t } = useTranslation("feedback");
  const id = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const withTitle = savedTitle !== undefined;
  const [title, setTitle] = useState(savedTitle ?? "");
  const [body, setBody] = useState(savedBody);

  useEffect(() => {
    const field = bodyRef.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  const changed =
    body.trim() !== savedBody || (withTitle && title.trim() !== savedTitle);
  const valid =
    body.trim().length > 0 &&
    body.length <= bodyMax &&
    (!withTitle ||
      (title.trim().length > 0 && title.length <= FEEDBACK_TITLE_MAX));

  return (
    <form
      className='mt-3 flex flex-col gap-5'
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed || !valid) return;
        void onSave({ title: title.trim(), body: body.trim() }).catch(
          () => undefined,
        );
      }}>
      {withTitle && (
        <div className='flex flex-col gap-2'>
          <div className='flex items-baseline justify-between gap-3'>
            <label
              htmlFor={`${id}-title`}
              className='text-sm font-semibold text-zinc-200'>
              {t("board.new.title_label")}
            </label>
            <LengthHint length={title.length} max={FEEDBACK_TITLE_MAX} />
          </div>
          <Input
            id={`${id}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={FEEDBACK_TITLE_MAX}
            autoComplete='off'
            className='h-11 text-[15px]'
          />
        </div>
      )}

      <div className='flex flex-col gap-2'>
        <div className='flex items-baseline justify-between gap-3'>
          {withTitle && (
            <label
              htmlFor={`${id}-body`}
              className='text-sm font-semibold text-zinc-200'>
              {t("board.new.body_label")}
            </label>
          )}
          <LengthHint length={body.length} max={bodyMax} />
        </div>
        <Textarea
          ref={bodyRef}
          id={`${id}-body`}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-label={withTitle ? undefined : t("board.thread.comment")}
          maxLength={bodyMax}
          rows={withTitle ? 8 : 4}
          className='resize-y px-4 py-3 text-[15px] leading-relaxed'
        />
      </div>

      <div className='flex flex-wrap items-center justify-end gap-2'>
        <Button
          type='button'
          variant='ghost'
          disabled={saving}
          onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type='submit' disabled={!changed || !valid} loading={saving}>
          {t("board.thread.save_edit")}
        </Button>
      </div>
    </form>
  );
};
