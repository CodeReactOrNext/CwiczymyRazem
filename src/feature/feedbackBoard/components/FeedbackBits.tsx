import { Chip, getChipCustomStyle } from "assets/components/ui/chip";
import { cn } from "assets/lib/utils";
import { formatDistanceToNow } from "date-fns";
import type {
  FeedbackCloseReason,
  FeedbackKind,
  FeedbackStatus,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { splitLinks } from "feature/feedbackBoard/utils/feedbackText";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import {
  Bug,
  CircleCheck,
  CircleDot,
  CircleHelp,
  CircleSlash,
  Lightbulb,
  type LucideIcon,
} from "lucide-react";

export const KIND_ICON: Record<FeedbackKind, LucideIcon> = {
  bug: Bug,
  question: CircleHelp,
  feedback: Lightbulb,
};

/**
 * A label's colour, the way GitHub colours its labels: a bug reads red at a
 * glance, a question blue, an idea in the brand's cyan. Rose has no chip of its
 * own, so it goes through the custom style.
 */
const KIND_CHIP: Record<
  FeedbackKind,
  { color: "blue" | "cyan" | "custom"; style?: React.CSSProperties }
> = {
  bug: { color: "custom", style: getChipCustomStyle("#fb7185") },
  question: { color: "blue" },
  feedback: { color: "cyan" },
};

export const KindChip = ({
  kind,
  className,
}: {
  kind: FeedbackKind;
  className?: string;
}) => {
  const { t } = useTranslation("feedback");
  const Icon = KIND_ICON[kind];
  return (
    <Chip
      size='sm'
      color={KIND_CHIP[kind].color}
      style={KIND_CHIP[kind].style}
      className={cn("shrink-0", className)}>
      <Icon className='h-3 w-3' aria-hidden />
      {t(`board.kinds.${kind}.label`)}
    </Chip>
  );
};

/** Open is green, done is purple, and closed without doing it is grey — GitHub's reading. */
const statusLook = (
  status: FeedbackStatus,
  closeReason: FeedbackCloseReason | null,
): { icon: LucideIcon; tone: string; chip: "emerald" | "purple" | "gray" } => {
  if (status === "open") {
    return { icon: CircleDot, tone: "text-emerald-400", chip: "emerald" };
  }
  if (closeReason === "completed" || closeReason === null) {
    return { icon: CircleCheck, tone: "text-purple-400", chip: "purple" };
  }
  return { icon: CircleSlash, tone: "text-zinc-400", chip: "gray" };
};

export const StatusIcon = ({
  status,
  closeReason,
  className,
}: {
  status: FeedbackStatus;
  closeReason: FeedbackCloseReason | null;
  className?: string;
}) => {
  const { t } = useTranslation("feedback");
  const { icon: Icon, tone } = statusLook(status, closeReason);
  return (
    <Icon
      className={cn("h-[18px] w-[18px] shrink-0", tone, className)}
      aria-label={t(`board.status.${status}`)}
    />
  );
};

export const StatusBadge = ({
  status,
  closeReason,
}: {
  status: FeedbackStatus;
  closeReason: FeedbackCloseReason | null;
}) => {
  const { t } = useTranslation("feedback");
  const { icon: Icon, chip } = statusLook(status, closeReason);
  return (
    <Chip color={chip} className='shrink-0'>
      <Icon className='h-3.5 w-3.5' aria-hidden />
      {t(`board.status.${status}`)}
    </Chip>
  );
};

/**
 * A body or a comment as its author typed it: line breaks kept, links
 * clickable, nothing else interpreted — no HTML, no Markdown to escape.
 */
export const LinkifiedText = ({
  text,
  className,
}: {
  text: string;
  className?: string;
}) => (
  <div
    className={cn(
      "whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-200",
      className,
    )}>
    {splitLinks(text).map((part, index) =>
      part.type === "link" ? (
        <a
          key={index}
          href={part.value}
          target='_blank'
          rel='noopener noreferrer nofollow ugc'
          className='break-all text-cyan-400 underline decoration-cyan-500/40 underline-offset-2 transition-colors hover:text-cyan-300'>
          {part.value}
        </a>
      ) : (
        <span key={index}>{part.value}</span>
      ),
    )}
  </div>
);

/** A counter that only shows up once it matters. */
export const LengthHint = ({ length, max }: { length: number; max: number }) =>
  length > max * 0.8 ? (
    <span
      className={cn(
        "text-xs tabular-nums",
        length >= max ? "text-red-400" : "text-zinc-400",
      )}>
      {length}/{max}
    </span>
  ) : null;

/** "3 days ago", in the player's language. */
export const useTimeAgo = () => {
  const locale = useDateFnsLocale();
  return (iso: string) =>
    formatDistanceToNow(new Date(iso), { addSuffix: true, locale });
};
