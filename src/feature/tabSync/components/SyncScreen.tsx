import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import { ChevronLeft, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

interface SyncScreenProps {
  children: ReactNode;
  onBack: () => void;
  backLabel: string;
}

/** Full-screen state outside the sync tool itself: loading, a message, an error. */
export function SyncScreen({ children, onBack, backLabel }: SyncScreenProps) {
  const { isElectron } = useElectronWindowControls();
  return (
    <div
      className={cn(
        "force-dark fixed inset-0 z-[60] flex flex-col bg-zinc-950 text-zinc-100",
        isElectron && "pt-10",
      )}>
      <div className='px-5 py-4'>
        <Button variant='ghost' onClick={onBack}>
          <ChevronLeft />
          {backLabel}
        </Button>
      </div>
      <div className='m-auto flex w-[min(380px,90%)] flex-col items-center gap-3 pb-24 text-center'>
        {children}
      </div>
    </div>
  );
}

export function SyncLoadingTab() {
  const { t } = useTranslation("backing_track");
  return (
    <>
      <Loader2 className='h-6 w-6 animate-spin text-zinc-500' />
      <div className='text-sm text-zinc-400'>{t("sync.loading_tab")}</div>
    </>
  );
}

export function SyncAnalyzing() {
  const { t } = useTranslation("backing_track");
  return (
    <>
      <div className='font-display text-lg font-bold'>
        {t("sync.analyzing")}
      </div>
      <div className='relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-800'>
        <div className='absolute inset-y-0 left-0 w-2/5 animate-pulse rounded-full bg-emerald-500' />
      </div>
      <div className='text-sm text-zinc-500'>{t("sync.analyzing_body")}</div>
    </>
  );
}
