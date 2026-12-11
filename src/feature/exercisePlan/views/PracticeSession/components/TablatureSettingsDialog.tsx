import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "assets/components/ui/sheet";
import { useMediaQuery } from "hooks/useMediaQuery";
import { useTranslation } from "hooks/useTranslation";

import { TablatureSettingsPanel } from "./TablatureSettingsPanel";

interface TablatureSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** On a wide screen, stand beside the tab instead of over it. */
  besideTab?: boolean;
}

/**
 * In-session shortcut to the tablature look settings. The full set — including
 * a live preview — also lives under Settings → Tablature; both edit the same
 * persisted store.
 */
export function TablatureSettingsDialog({
  open,
  onOpenChange,
  besideTab = false,
}: TablatureSettingsDialogProps) {
  const { t } = useTranslation("session");
  const isWide = useMediaQuery("(min-width: 1024px)");

  if (besideTab && isWide) {
    return (
      // Not modal: nothing dims the tab, which changes as the controls move —
      // and it can be played with the panel up.
      <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
        <SheetContent
          side='right'
          // Over the session's own full-screen layer, like the dialog below.
          className='z-[99999999] flex w-[28rem] flex-col gap-0 border-l-0 p-0 text-white focus:outline-none sm:max-w-none'
          // A press on the tab is meant for the tab.
          onInteractOutside={(event) => event.preventDefault()}
          // Focus goes to the panel, not to its first slider: the arrow keys would move it.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
          }}>
          <SheetHeader className='space-y-1 px-6 pb-4 pr-16 pt-6'>
            <SheetTitle>{t("tab.settings")}</SheetTitle>
            <SheetDescription>{t("tab.settings_description")}</SheetDescription>
          </SheetHeader>
          <div className='min-h-0 flex-1 overflow-y-auto px-6 pb-6'>
            <TablatureSettingsPanel />
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The practice session is itself a full-screen layer — z-[999999] on desktop,
          z-[9999999] on mobile — so the default z-50 dialog renders behind it: visible
          to hit-testing (that layer is pointer-events:none while a modal is open) but
          painted over. Both the panel and its backdrop have to clear the mobile layer
          too, hence the same tier every other in-session dialog uses. */}
      <DialogContent
        className='z-[99999999] bg-zinc-950 text-white'
        overlayClassName='z-[99999998]'>
        <DialogHeader>
          <DialogTitle>{t("tab.settings")}</DialogTitle>
          <DialogDescription className='text-zinc-400'>
            {t("tab.settings_description")}
          </DialogDescription>
        </DialogHeader>

        {/* The dialog shell does not scroll on desktop (sm:h-auto + overflow-visible),
            so the settings list owns its own scroll — otherwise the lower sections
            fall off-screen and become unreachable. */}
        <div className='max-h-[70vh] overflow-y-auto pb-2 pr-1'>
          <TablatureSettingsPanel />
        </div>
      </DialogContent>
    </Dialog>
  );
}
