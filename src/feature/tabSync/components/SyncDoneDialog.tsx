import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "assets/components/ui/dialog";
import { useTranslation } from "hooks/useTranslation";

interface SyncDoneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  good: number;
  total: number;
  onPractice: () => void;
  onPin: () => void;
  onBack: () => void;
}

/** After Done: the sync is already saved; this only says so and offers what's next. */
export function SyncDoneDialog({
  open,
  onOpenChange,
  good,
  total,
  onPractice,
  onPin,
  onBack,
}: SyncDoneDialogProps) {
  const { t } = useTranslation("backing_track");
  const all = total > 0 && good === total;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='z-[90] flex flex-col gap-5 sm:max-w-md'
        overlayClassName='z-[85]'>
        <DialogTitle className='pr-10 font-display text-xl font-extrabold'>
          {t("sync.done_title")}
        </DialogTitle>
        <div className='flex items-center gap-4 rounded-lg bg-zinc-950 px-4 py-3.5'>
          <span className='font-teko text-4xl tabular-nums leading-[0.9] text-emerald-300'>
            {good}/{total}
          </span>
          <span className='text-sm leading-snug text-zinc-400'>
            {all ? t("sync.done_all") : t("sync.done_some")}
          </span>
        </div>
        <div className='flex flex-col gap-2'>
          <Button size='lg' onClick={onPractice}>
            {t("sync.practice_now")}
          </Button>
          <Button size='lg' variant='ghost' onClick={onPin}>
            {t("sync.pin_to_song")}
          </Button>
          <Button size='lg' variant='ghost' onClick={onBack}>
            {t("sync.back_to_tabs")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
