import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "assets/components/ui/dialog";
import { useTranslation } from "hooks/useTranslation";
import { Folder, HardDrive } from "lucide-react";
import type { TabFolderScan } from "types/tabFolders";

/** How many of the folder's own folders the preview names before "and N more". */
const SHOWN_FOLDERS = 8;

interface LinkTabFolderDialogProps {
  scan: TabFolderScan | null;
  isLinking: boolean;
  onClose: () => void;
  /** Picks another folder in place of this one. */
  onChange: () => void;
  onLink: () => void;
}

/**
 * What the desktop app found in the folder the player picked, before it goes
 * on the shelf. Nothing is copied: the folder is read where it is.
 */
export function LinkTabFolderDialog({ scan, isLinking, onClose, onChange, onLink }: LinkTabFolderDialogProps) {
  const { t } = useTranslation("library");
  const shown = scan?.folders.slice(0, SHOWN_FOLDERS) ?? [];
  const hidden = (scan?.folders.length ?? 0) - shown.length;
  const problem = scan?.problem
    ? t(`gp.link_problem_${scan.problem.replace(/-/g, "_")}`, { name: scan.otherFolder ?? "" })
    : null;
  const canLink = !!scan && !scan.problem && scan.tabCount > 0;

  return (
    <Dialog open={!!scan} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='flex flex-col gap-6 sm:max-w-md'>
        <DialogTitle className='font-display text-xl font-extrabold'>{t("gp.link_folder")}</DialogTitle>

        {scan && (
          <>
            <div className='flex items-center gap-4 rounded-lg bg-zinc-800/50 px-4 py-3.5'>
              <HardDrive className='h-7 w-7 shrink-0 text-zinc-300' aria-hidden='true' />
              <div className='min-w-0 flex-1'>
                <p className='truncate text-base font-bold text-white'>{scan.name}</p>
                <p className='mt-0.5 text-[13px] tabular-nums text-zinc-400'>
                  {t("gp.tabs_count", { count: scan.tabCount })}
                  {scan.folders.length > 0 && ` · ${t("gp.folders_count", { count: scan.folders.length })}`}
                </p>
              </div>
              <Button variant='ghost' size='sm' onClick={onChange} disabled={isLinking}>
                {t("gp.link_folder_change")}
              </Button>
            </div>

            {problem ? (
              <p role='alert' className='text-sm text-amber-300'>
                {problem}
              </p>
            ) : scan.tabCount === 0 ? (
              <p className='text-sm text-zinc-400'>{t("gp.link_folder_no_tabs")}</p>
            ) : (
              <ul className='space-y-0.5'>
                {shown.map((folder) => (
                  <li key={folder.name} className='flex items-center gap-3 px-1 py-2 text-sm text-zinc-200'>
                    <Folder className='h-4 w-4 shrink-0 text-zinc-500' aria-hidden='true' />
                    <span className='min-w-0 flex-1 truncate'>{folder.name}</span>
                    <span className='tabular-nums text-zinc-400'>{t("gp.tabs_count", { count: folder.tabCount })}</span>
                  </li>
                ))}
                {hidden > 0 && (
                  <li className='px-1 py-2 text-sm text-zinc-400'>{t("gp.link_folder_more", { count: hidden })}</li>
                )}
                {scan.looseCount > 0 && scan.folders.length > 0 && (
                  <li className='flex items-center gap-3 px-1 py-2 text-sm text-zinc-200'>
                    <Folder className='h-4 w-4 shrink-0 text-zinc-500' aria-hidden='true' />
                    <span className='min-w-0 flex-1 truncate'>{t("gp.link_folder_loose", { name: scan.name })}</span>
                    <span className='tabular-nums text-zinc-400'>{t("gp.tabs_count", { count: scan.looseCount })}</span>
                  </li>
                )}
              </ul>
            )}

            <div className='flex justify-end gap-3'>
              <Button variant='ghost' size='lg' className='px-5' onClick={onClose} disabled={isLinking}>
                {t("gp.cancel")}
              </Button>
              <Button size='lg' className='px-6' onClick={onLink} disabled={!canLink} loading={isLinking}>
                {t("gp.link_folder_confirm")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
