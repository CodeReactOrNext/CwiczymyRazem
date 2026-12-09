import { useQueryClient } from "@tanstack/react-query";
import { cn } from "assets/lib/utils";
import type { ChatAttachment } from "feature/chat/types/chat.types";
import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { defaultPlans } from "feature/exercisePlan/data/plansAgregat";
import { publicPlansQueryKey } from "feature/exercisePlan/hooks/useExercisePlans";
import { getPublicExercisePlans } from "feature/exercisePlan/services/getPublicExercisePlans";
import { KIND_ICON } from "feature/feedbackBoard/components/FeedbackBits";
import { useCommunityDrawer } from "feature/logsBox/hooks/useCommunityDrawer";
import { useTranslation } from "hooks/useTranslation";
import type { ActivityPreview } from "layouts/LogsBoxLayout/components/Logs/ActivityStartModal";
import {
  ItemPill,
  resolveRolledItem,
} from "layouts/LogsBoxLayout/components/Logs/Logs";
import {
  ArrowUpRight,
  Dumbbell,
  ListChecks,
  type LucideIcon,
  Music,
  Play,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-500/60";

const KIND_META = {
  exercise: { label: "Exercise", Icon: Dumbbell, tone: "text-emerald-400" },
  plan: { label: "Plan", Icon: ListChecks, tone: "text-cyan-400" },
  song: { label: "Song", Icon: Music, tone: "text-purple-400" },
  recording: { label: "Recording", Icon: Video, tone: "text-amber-400" },
  feedback: { label: "Feedback", Icon: KIND_ICON.feedback, tone: "text-zinc-300" },
} as const;

/** The card body shared by everything but gear: kind, title, a line under it, and what clicking does. */
const CardBody = ({
  kind,
  title,
  subtitle,
  action,
  kindLabel,
  icon,
  ActionIcon = Play,
}: {
  kind: keyof typeof KIND_META;
  title: string;
  subtitle?: string | null;
  action: string;
  /** Overrides the kind's own label — a thread says "Feedback #93". */
  kindLabel?: string;
  /** Overrides the kind's own icon — a thread shows its label's. */
  icon?: LucideIcon;
  ActionIcon?: LucideIcon;
}) => {
  const { t } = useTranslation("chat");
  const { label, Icon: KindIcon, tone } = KIND_META[kind];
  const Icon = icon ?? KindIcon;

  return (
    <>
      <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800/80'>
        <Icon className={cn("h-5 w-5", tone)} />
      </span>
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className={cn("text-[11px] font-semibold", tone)}>{kindLabel ?? t(`attachment.kinds.${kind}`, label)}</span>
        <span className='truncate text-sm font-semibold text-zinc-100'>
          {title}
        </span>
        {subtitle && (
          <span className='truncate text-xs text-zinc-400'>{subtitle}</span>
        )}
      </span>
      <span className='flex shrink-0 items-center gap-1 text-xs font-semibold text-zinc-300'>
        <ActionIcon className='h-3.5 w-3.5' />
        {action}
      </span>
    </>
  );
};

const cardClass = cn(
  "flex w-full min-w-0 items-center gap-3 rounded-lg bg-zinc-900/60 p-3 text-left transition-colors hover:bg-zinc-800/80 active:click-behavior",
  FOCUS_RING,
);

/**
 * A player's own plan, shared while it was public. It is not in the catalog, so
 * the click looks it up among the community plans — the list /timer/plans reads
 * too — and opens the same "start this" preview a catalog plan does.
 */
const CommunityPlanCard = ({
  attachment,
  onOpenActivity,
}: {
  attachment: Extract<ChatAttachment, { kind: "plan" }>;
  onOpenActivity: (preview: ActivityPreview) => void;
}) => {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const [isOpening, setIsOpening] = useState(false);

  const open = async () => {
    setIsOpening(true);
    try {
      const plans = await queryClient.fetchQuery({
        queryKey: publicPlansQueryKey,
        queryFn: getPublicExercisePlans,
        staleTime: 5 * 60 * 1000,
      });
      const plan = plans.find((p) => p.id === attachment.id);
      // Made private or deleted since it was shared.
      if (plan) onOpenActivity({ kind: "plan", plan });
      else toast(t("attachment.plan_unavailable"));
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <button
      type='button'
      disabled={isOpening}
      aria-busy={isOpening}
      onClick={open}
      className={cardClass}>
      <CardBody
        kind='plan'
        title={attachment.title}
        subtitle={attachment.subtitle}
        action={t("attachment.play")}
      />
    </button>
  );
};

/**
 * Something from the app shared into the room. Exercises and plans open the
 * same "start this" preview the activity feed uses, so seeing it in chat is one
 * click from playing it too.
 */
export const ChatAttachmentCard = ({
  attachment,
  onOpenActivity,
  onOpenRecording,
}: {
  attachment: ChatAttachment;
  onOpenActivity: (preview: ActivityPreview) => void;
  onOpenRecording: (recordingId: string) => void;
}) => {
  const { t } = useTranslation("chat");
  switch (attachment.kind) {
    case "exercise": {
      const exercise = exercisesAgregat.find((ex) => ex.id === attachment.id);
      return (
        <button
          type='button'
          disabled={!exercise}
          onClick={() =>
            exercise && onOpenActivity({ kind: "exercise", exercise })
          }
          className={cardClass}>
          <CardBody
            kind='exercise'
            title={attachment.title}
            subtitle={attachment.subtitle}
            action={t("attachment.play")}
          />
        </button>
      );
    }
    case "plan": {
      const plan = defaultPlans.find((p) => p.id === attachment.id);
      if (!plan) {
        return (
          <CommunityPlanCard
            attachment={attachment}
            onOpenActivity={onOpenActivity}
          />
        );
      }
      return (
        <button
          type='button'
          onClick={() => onOpenActivity({ kind: "plan", plan })}
          className={cardClass}>
          <CardBody
            kind='plan'
            title={attachment.title}
            subtitle={attachment.subtitle}
            action={t("attachment.play")}
          />
        </button>
      );
    }
    case "song":
      return (
        <Link
          href={`/songs?view=explore&songId=${encodeURIComponent(attachment.id)}`}
          className={cardClass}>
          <CardBody
            kind='song'
            title={attachment.title}
            subtitle={attachment.artist}
            action={t("attachment.open")}
          />
        </Link>
      );
    case "recording":
      return (
        <button
          type='button'
          onClick={() => onOpenRecording(attachment.id)}
          className={cardClass}>
          <CardBody
            kind='recording'
            title={attachment.title}
            subtitle={attachment.subtitle}
            action={t("attachment.watch")}
          />
        </button>
      );
    case "feedback":
      return (
        <Link
          href={`/feedback/${attachment.number}`}
          // The thread opens as a page: the drawer would sit on top of it.
          onClick={() => useCommunityDrawer.getState().setOpen(false)}
          className={cardClass}>
          <CardBody
            kind='feedback'
            icon={KIND_ICON[attachment.label]}
            kindLabel={`${t("attachment.kinds.feedback")} #${attachment.number}`}
            title={attachment.title}
            subtitle={t(`attachment.feedback_status.${attachment.status}`)}
            action={t("attachment.open")}
            ActionIcon={ArrowUpRight}
          />
        </Link>
      );
    case "item": {
      const { rolledGuitar, rolledEffect, level } = resolveRolledItem(
        attachment.rolledItem,
      );
      return (
        <div className='rounded-lg bg-zinc-900/60 p-3'>
          <ItemPill
            itemType={attachment.itemType}
            itemName={attachment.itemName}
            itemBrand={attachment.itemBrand}
            itemRarity={attachment.itemRarity}
            itemImageId={attachment.itemImageId}
            level={level}
            rolledGuitar={rolledGuitar}
            rolledEffect={rolledEffect}
          />
        </div>
      );
    }
  }
};
