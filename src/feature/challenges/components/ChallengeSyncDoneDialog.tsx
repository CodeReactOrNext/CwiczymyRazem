import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "assets/components/ui/dialog";
import type { ChallengeSong } from "feature/challenges/types/challenge.types";

const SYNCED_TO = {
  recording:
    "Bars in sync with your recording. If you haven't yet, switch to YouTube and line the video up first.",
  video:
    "Bars in sync with the video. Breaks and held chords have nothing to check, so not every bar counts.",
  ear: "Bars placed on the video. Past the last one the tab goes on at the same speed.",
};

interface ChallengeSyncDoneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  song: ChallengeSong;
  /** Bars in sync or, by ear, the last bar placed; of all the tab's bars. */
  good: number;
  total: number;
  /** What the bars were synced to: a file, the video's own waveform, or the video by ear. */
  syncedTo: "recording" | "video" | "ear";
  /** The open tab is the one players download. */
  isLinkedTab: boolean;
  isSaving: boolean;
  onSave: (options: { publish: boolean }) => void;
}

/**
 * Done in the sync tool when it was opened for a challenge song: the sync goes
 * to the song itself. For the owner only, in English like the admin panel.
 */
export const ChallengeSyncDoneDialog = ({
  open,
  onOpenChange,
  song,
  good,
  total,
  syncedTo,
  isLinkedTab,
  isSaving,
  onSave,
}: ChallengeSyncDoneDialogProps) => {
  const isLive = !!song.playAlong && !song.playAlong.draft;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='z-[90] flex flex-col gap-5 sm:max-w-md'
        overlayClassName='z-[85]'>
        <DialogTitle className='pr-10 font-display text-xl font-extrabold'>
          Save to {song.title}
        </DialogTitle>
        <div className='flex items-center gap-4 rounded-lg bg-zinc-950 px-4 py-3.5'>
          <span className='font-teko text-4xl tabular-nums leading-[0.9] text-emerald-300'>
            {good}/{total}
          </span>
          <span className='text-sm leading-snug text-zinc-400'>
            {!isLinkedTab
              ? "This isn't the tab linked to the song, so players couldn't use this sync."
              : SYNCED_TO[syncedTo]}
          </span>
        </div>
        {isLinkedTab && (
          <div className='flex flex-col gap-2'>
            {!isLive && (
              <Button
                size='lg'
                loading={isSaving}
                onClick={() => onSave({ publish: false })}>
                Save and try it
              </Button>
            )}
            <Button
              size='lg'
              variant={isLive ? "default" : "ghost"}
              disabled={isSaving}
              onClick={() => onSave({ publish: true })}>
              {isLive ? "Save for everyone" : "Save and publish"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
