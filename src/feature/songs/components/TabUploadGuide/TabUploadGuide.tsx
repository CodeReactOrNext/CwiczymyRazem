import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { TabPreviewStrip } from "feature/songs/components/TabUploadGuide/TabPreviewStrip";
import { useTranslation } from "hooks/useTranslation";
import { AudioLines, Download, Loader2, Upload } from "lucide-react";
import Link from "next/link";
import type { DragEvent, ReactNode } from "react";
import { useState } from "react";
import { readDroppedFiles } from "utils/droppedFiles";

/** Where a browser player gets the app that plays a tab with its recording. */
export const DESKTOP_APP_PAGE = "/features/desktop-guitar-practice-app";

interface TabUploadGuideProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens the system file picker. */
  onChooseFiles: () => void;
  /** Files dropped onto the dialog, folders already opened. */
  onDropFiles: (files: File[]) => void;
  /** The desktop app also takes a song's arrangement XMLs with its recording. */
  takesArrangements: boolean;
  /** Where the files end up, and what they may weigh. */
  limitNote: string;
}

/**
 * The sites and programs the guide names. They are spelled the same in every
 * language, so the translated sentence is linked by name.
 */
const SOURCE_LINKS: Record<string, string> = {
  "Ultimate Guitar": "https://www.ultimate-guitar.com",
  "Guitar Pro": "https://www.guitar-pro.com",
  TuxGuitar: "https://github.com/helge17/tuxguitar",
  "Editor on Fire": "https://github.com/raynebc/editor-on-fire",
};

const SOURCE_NAMES = new RegExp(`(${Object.keys(SOURCE_LINKS).join("|")})`);

function WithSourceLinks({ text }: { text: string }) {
  return (
    <>
      {text.split(SOURCE_NAMES).map((piece, index) =>
        SOURCE_LINKS[piece] ? (
          <a
            key={index}
            href={SOURCE_LINKS[piece]}
            target='_blank'
            rel='noopener noreferrer'
            className='text-zinc-300 underline decoration-zinc-600 underline-offset-2 transition-colors hover:text-white'>
            {piece}
          </a>
        ) : (
          piece
        ),
      )}
    </>
  );
}

/** One kind of file: a picture of what it turns into, a name and one sentence. */
function FileKindCard({
  preview,
  title,
  badge,
  text,
  source,
  action,
}: {
  preview: ReactNode;
  title: string;
  /** Where this kind of file opens, when it isn't here. */
  badge?: string;
  text: string;
  /** Where a player gets such files, in small print. */
  source?: string;
  action?: ReactNode;
}) {
  return (
    <div className='flex flex-col gap-4 rounded-lg bg-zinc-800/40 p-3 pb-5'>
      {preview}
      <div className='space-y-1.5 px-2'>
        <p className='flex flex-wrap items-center gap-2 text-base font-semibold text-white'>
          {title}
          {badge && <span className='rounded bg-zinc-700 px-2 py-0.5 text-xs font-medium text-zinc-200'>{badge}</span>}
        </p>
        <p className='text-sm leading-relaxed text-zinc-300'>{text}</p>
        {source && (
          <p className='pt-1 text-[13px] leading-relaxed text-zinc-400'>
            <WithSourceLinks text={source} />
          </p>
        )}
        {action && <div className='pt-2'>{action}</div>}
      </div>
    </div>
  );
}

/** Drag state and drop handlers for whatever element takes the files. */
export function useTabFileDrop(onDropFiles: (files: File[]) => void) {
  const [isDragging, setIsDragging] = useState(false);

  const carriesFiles = (event: DragEvent<HTMLElement>) => event.dataTransfer.types.includes("Files");

  return {
    isDragging,
    dropProps: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setIsDragging(true);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setIsDragging(false);
        // Folders are opened, so a song's whole folder can be dropped at once.
        void readDroppedFiles(event.dataTransfer).then((dropped) => {
          if (dropped.length > 0) onDropFiles(dropped);
        });
      },
    },
  };
}

interface TabUploadPanelProps {
  /** From useTabFileDrop, whose handlers sit on the surrounding dialog. */
  isDragging: boolean;
  /** Opens the system file picker. */
  onChooseFiles: () => void;
  /** The desktop app also takes a song's arrangement XMLs with its recording. */
  takesArrangements: boolean;
  /** Where the files end up, and what they may weigh. */
  limitNote: string;
  /** Set while a file is being saved: replaces the prompt and the button. */
  busyLabel?: string;
  /** Why the last file was turned down. */
  error?: string | null;
  /** Shown between the drop area and the kinds of files, e.g. the tabs already uploaded. */
  children?: ReactNode;
}

/** The drop area and the two kinds of files it takes: the body of every tab upload. */
export function TabUploadPanel({
  isDragging,
  onChooseFiles,
  takesArrangements,
  limitNote,
  busyLabel,
  error,
  children,
}: TabUploadPanelProps) {
  const { t } = useTranslation("library");

  return (
    <>
      <div
        className={cn(
          "flex flex-col items-center gap-4 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
          isDragging ? "border-emerald-500/60 bg-emerald-500/10" : "border-zinc-700 bg-zinc-800/40",
        )}>
        {busyLabel ? (
          <>
            <Loader2 className='h-8 w-8 animate-spin text-zinc-400' />
            <p className='text-sm font-semibold text-white'>{busyLabel}</p>
          </>
        ) : (
          <>
            <Upload className={cn("h-8 w-8", isDragging ? "text-emerald-400" : "text-zinc-400")} />
            <p className='text-base font-semibold text-white'>{t("gp.upload_guide_drag")}</p>
            {error && (
              <p role='alert' className='max-w-md text-[13px] leading-relaxed text-red-300'>
                {error}
              </p>
            )}
            <Button onClick={onChooseFiles}>{t("gp.upload_guide_choose")}</Button>
            <p className='text-[13px] text-zinc-400'>{limitNote}</p>
          </>
        )}
      </div>

      {children}

      <div className='grid gap-3 sm:grid-cols-2'>
        <FileKindCard
          preview={
            <TabPreviewStrip
              variant='band'
              bandParts={[t("gp.upload_guide_part_drums"), t("gp.upload_guide_part_bass"), t("gp.upload_guide_part_rhythm")]}
            />
          }
          title={t("gp.upload_guide_gp_title")}
          text={t("gp.upload_guide_gp_text")}
          source={t("gp.upload_guide_gp_source")}
        />
        {takesArrangements ? (
          <FileKindCard
            preview={<TabPreviewStrip variant='recording' playing />}
            title={t("gp.upload_guide_pack_title")}
            text={t("gp.upload_guide_pack_text")}
            source={t("gp.upload_guide_pack_source")}
          />
        ) : (
          <FileKindCard
            preview={<TabPreviewStrip variant='recording' />}
            title={t("gp.upload_guide_pack_title")}
            badge={t("gp.upload_guide_desktop_badge")}
            text={t("gp.upload_guide_pack_web")}
            action={
              <Button asChild variant='secondary'>
                <Link href={DESKTOP_APP_PAGE} target='_blank'>
                  <Download />
                  {t("gp.upload_guide_get_desktop")}
                </Link>
              </Button>
            }
          />
        )}
      </div>

      {takesArrangements && (
        <p className='flex items-center gap-2.5 text-sm text-zinc-300'>
          <AudioLines className='h-4 w-4 shrink-0 text-emerald-400' />
          {t("gp.upload_guide_pack_later")}
        </p>
      )}
    </>
  );
}

/** Shown before the file picker: which files My Tabs takes. */
export function TabUploadGuide({
  open,
  onOpenChange,
  onChooseFiles,
  onDropFiles,
  takesArrangements,
  limitNote,
}: TabUploadGuideProps) {
  const { t } = useTranslation("library");
  const { isDragging, dropProps } = useTabFileDrop(onDropFiles);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The whole dialog takes the drop, so a near miss still lands. */}
      <DialogContent className='sm:max-w-4xl' {...dropProps}>
        <DialogHeader>
          <DialogTitle>{t("gp.upload_guide_title")}</DialogTitle>
        </DialogHeader>

        <TabUploadPanel
          isDragging={isDragging}
          onChooseFiles={onChooseFiles}
          takesArrangements={takesArrangements}
          limitNote={limitNote}
        />
      </DialogContent>
    </Dialog>
  );
}
