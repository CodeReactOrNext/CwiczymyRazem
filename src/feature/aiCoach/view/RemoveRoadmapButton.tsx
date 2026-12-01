import { Button } from "assets/components/ui/button";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { removeRoadmap } from "feature/aiCoach/services/removeRoadmap.service";
import { useTranslation } from "hooks/useTranslation";
import { LogOut, Trash2 } from "lucide-react";
import posthog from "posthog-js";
import { useState } from "react";
import { toast } from "sonner";

interface RemoveRoadmapButtonProps {
  roadmapId: string;
  /** `delete`: the player's own roadmap, for good. `leave`: off their list, progress reset. */
  action: "delete" | "leave";
  /** Called once it went through — refresh the lists and go back. */
  onRemoved: () => void | Promise<void>;
}

/** The key in an open roadmap's banner that deletes it or takes it off My Roadmaps, after asking. */
export const RemoveRoadmapButton = ({
  roadmapId,
  action,
  onRemoved,
}: RemoveRoadmapButtonProps) => {
  const { t } = useTranslation("ai_coach");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const Icon = action === "delete" ? Trash2 : LogOut;

  const confirm = async () => {
    setBusy(true);
    try {
      await removeRoadmap(roadmapId, action);
      posthog.capture(
        action === "delete" ? "roadmap_deleted" : "roadmap_left",
        { roadmapId },
      );
      setOpen(false);
      toast.success(t(`remove.${action}.done`));
      await onRemoved();
    } catch {
      toast.error(t("remove.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='lg'
        onClick={() => setOpen(true)}>
        <Icon />
        {t(`remove.${action}.key`)}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t(`remove.${action}.title`)}
        description={t(`remove.${action}.body`)}
        confirmLabel={t(`remove.${action}.confirm`)}
        cancelLabel={t("remove.cancel")}
        onConfirm={confirm}
        destructive
        loading={busy}
      />
    </>
  );
};
