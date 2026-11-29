import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { ARRANGEMENT_AUDIO_EXTENSIONS } from "feature/songPack/services/arrangementImport";
import { ARRANGEMENT_XML_EXTENSION } from "feature/songPack/utils/arrangementXml";
import { GP_EXTENSIONS } from "feature/songs/services/gp5Parser.service";
import { useTranslation } from "hooks/useTranslation";
import type { LucideIcon } from "lucide-react";
import { AudioLines, FileMusic, Loader2, Upload } from "lucide-react";
import type { DragEvent, ReactNode } from "react";
import { useState } from "react";
import { readDroppedFiles } from "utils/droppedFiles";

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

const extensionLabel = (extension: string) => extension.slice(1).toUpperCase();

/**
 * The sites and programs the guide names. They are spelled the same in every
 * language, so the translated sentence is linked by name.
 */
const SOURCE_LINKS: Record<string, string> = {
  "Ultimate Guitar": "https://www.ultimate-guitar.com",
  Songsterr: "https://www.songsterr.com",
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
            className='font-medium text-zinc-200 underline underline-offset-2 transition-colors hover:text-white'>
            {piece}
          </a>
        ) : (
          piece
        ),
      )}
    </>
  );
}

function FormatRow({
  icon: Icon,
  title,
  text,
  note,
  sourceLabel,
  source,
  extensions,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  /** A second, separate thought under the description. */
  note?: string;
  /** Where a player gets such files from. */
  sourceLabel: string;
  source: string;
  extensions: readonly string[];
}) {
  return (
    <div className='flex gap-4 rounded-lg bg-zinc-800/40 p-4'>
      <Icon className='mt-0.5 h-5 w-5 shrink-0 text-zinc-400' />
      <div className='min-w-0 space-y-2'>
        <p className='text-sm font-semibold text-white'>{title}</p>
        {text && <p className='text-[13px] leading-relaxed text-zinc-400'>{text}</p>}
        {note && <p className='text-[13px] leading-relaxed text-zinc-400'>{note}</p>}
        <p className='text-[13px] leading-relaxed text-zinc-400'>
          <span className='font-medium text-zinc-200'>{sourceLabel}</span>{" "}
          <WithSourceLinks text={source} />
        </p>
        <div className='flex flex-wrap gap-1.5 pt-1'>
          {extensions.map((extension) => (
            <Chip
              key={extension}
              size='sm'
              color='gray'
              className='bg-zinc-700/50 font-medium hover:bg-zinc-700/50'>
              {extensionLabel(extension)}
            </Chip>
          ))}
        </div>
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
  /** Shown between the drop area and the formats, e.g. the tabs already uploaded. */
  children?: ReactNode;
}

/** The drop area and the formats it takes: the body of every tab upload. */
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
          "flex flex-col items-center gap-4 rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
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
            <p className='text-sm font-semibold text-white'>{t("gp.upload_guide_drag")}</p>
            {error && (
              <p role='alert' className='max-w-md text-[13px] leading-relaxed text-red-300'>
                {error}
              </p>
            )}
            <Button onClick={onChooseFiles}>{t("gp.upload_guide_choose")}</Button>
            <p className='text-xs text-zinc-500'>
              {[
                ...GP_EXTENSIONS,
                ...(takesArrangements ? [ARRANGEMENT_XML_EXTENSION, ...ARRANGEMENT_AUDIO_EXTENSIONS] : []),
              ]
                .map(extensionLabel)
                .join(" · ")}
            </p>
          </>
        )}
      </div>

      {children}

      <div className={cn("grid gap-3", takesArrangements && "sm:grid-cols-2")}>
        <FormatRow
          icon={FileMusic}
          title={t("gp.upload_guide_gp_title")}
          sourceLabel={t("gp.upload_guide_source_label")}
          source={t("gp.upload_guide_gp_source")}
          extensions={GP_EXTENSIONS}
        />
        {takesArrangements && (
          <FormatRow
            icon={AudioLines}
            title={t("gp.upload_guide_pack_title")}
            text={t("gp.upload_guide_pack_text")}
            note={t("gp.upload_guide_pack_later")}
            sourceLabel={t("gp.upload_guide_source_label")}
            source={t("gp.upload_guide_pack_source")}
            extensions={[ARRANGEMENT_XML_EXTENSION, ...ARRANGEMENT_AUDIO_EXTENSIONS]}
          />
        )}
      </div>

      <p className='text-[13px] leading-relaxed text-zinc-400'>{limitNote}</p>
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
