import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "assets/components/ui/dialog";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import { ChevronLeft, X } from "lucide-react";
import { useState } from "react";

import { useTakeStore } from "../store/takeStore";
import { CameraSyncPanel } from "./CameraSyncPanel";
import { NewTakePane } from "./NewTakePane";
import { TAKES_QUERY_KEY, TakesPane } from "./TakesPane";

export type RecorderTab = "new" | "takes";

interface TakeRecorderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: RecorderTab;
  onTabChange: (tab: RecorderTab) => void;
  onStart: () => void;
}

/**
 * The Record window: a take is set up and started here, with the picture it
 * will film in view, and what was recorded is listed. The camera is measured
 * in it too, in place of the setup, so nothing opens on top of it.
 *
 * Above the session (z-[99999999]), like the session's other dialogs.
 */
export function TakeRecorderDialog({ open, onOpenChange, tab, onTabChange, onStart }: TakeRecorderDialogProps) {
  const { t } = useTranslation("session");
  const cameraId = useTakeStore((state) => state.cameraId);
  const cameraLabel = useTakeStore((state) => state.cameraLabel);
  const [measuring, setMeasuring] = useState(false);

  const takes = useQuery({
    queryKey: TAKES_QUERY_KEY,
    queryFn: () => window.takes?.list() ?? [],
    enabled: open,
  });

  const handleOpenChange = (next: boolean) => {
    if (!next) setMeasuring(false);
    onOpenChange(next);
  };

  const showsMeasuring = measuring && tab === "new" && !!cameraId;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        hideCloseButton
        overlayClassName='z-[99999998]'
        className='z-[99999999] gap-6 bg-zinc-900 text-zinc-100 sm:max-w-[1040px] sm:overflow-y-auto sm:p-7'>
        <div className='flex min-w-0 items-center gap-4'>
          {showsMeasuring ? (
            <>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() => setMeasuring(false)}
                aria-label={t("takes.back")}>
                <ChevronLeft />
              </Button>
              <DialogTitle className='text-lg'>{t("takes.sync.title")}</DialogTitle>
              <span className='min-w-0 truncate text-sm text-zinc-400'>{cameraLabel}</span>
            </>
          ) : (
            <>
              <DialogTitle className='text-lg'>{t("takes.title")}</DialogTitle>
              <SegmentedControl<RecorderTab>
                label={t("takes.title")}
                selected={[tab]}
                onSelect={onTabChange}
                options={[
                  { value: "new", label: t("takes.tab.new") },
                  { value: "takes", label: t("takes.tab.takes"), count: takes.data?.length },
                ]}
              />
            </>
          )}
          <span className='flex-1' />
          <DialogClose asChild>
            <Button type='button' variant='ghost' size='icon' aria-label={t("takes.close")}>
              <X />
            </Button>
          </DialogClose>
        </div>
        <DialogDescription className='sr-only'>{t("takes.dialog_description")}</DialogDescription>

        {showsMeasuring && cameraId ? (
          <CameraSyncPanel
            camera={{ deviceId: cameraId, label: cameraLabel }}
            onSaved={() => setMeasuring(false)}
          />
        ) : tab === "new" ? (
          <NewTakePane onMeasure={() => setMeasuring(true)} onStart={onStart} />
        ) : (
          <TakesPane takes={takes.data ?? []} onNewTake={() => onTabChange("new")} />
        )}
      </DialogContent>
    </Dialog>
  );
}
