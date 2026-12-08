import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { PlayAlongLinksDialog } from "feature/challenges/components/PlayAlongLinksDialog";
import {
  addChallengeTab,
  findChallengeTab,
} from "feature/challenges/services/challengeTab.service";
import type { ChallengeSong } from "feature/challenges/types/challenge.types";
import { GP_EXTENSIONS } from "feature/songs/services/gp5Parser.service";
import { AudioLines, ExternalLink, FileMusic, Link2 } from "lucide-react";
import { useRouter } from "next/router";
import { useRef, useState } from "react";
import { toast } from "sonner";

interface PlayAlongAdminControlsProps {
  challengeId: string;
  song: ChallengeSong;
  userId: string;
  className?: string;
}

/**
 * The owner's buttons on a board song, in English like the admin panel. Sync
 * opens the linked tab in the tab sync tool next to the song's video, and saves
 * back to this song; Links holds the video, the Ultimate Guitar page and the
 * start.
 */
export const PlayAlongAdminControls = ({
  challengeId,
  song,
  userId,
  className,
}: PlayAlongAdminControlsProps) => {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isLinksOpen, setIsLinksOpen] = useState(false);
  const [isFileOpen, setIsFileOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const { playAlong } = song;

  const openTool = (fileId: string) =>
    router.push(
      `/challenges/sync/${encodeURIComponent(song.songId)}?tab=${encodeURIComponent(fileId)}`,
    );

  const sync = async () => {
    setIsBusy(true);
    try {
      const fileId = await findChallengeTab(userId, song);
      if (fileId) {
        await openTool(fileId);
        return;
      }
      setFileError(null);
      setIsFileOpen(true);
    } catch {
      toast.error("Couldn't read My Tabs");
    } finally {
      setIsBusy(false);
    }
  };

  const addFile = async (file: File) => {
    if (!playAlong) return;
    setIsBusy(true);
    setFileError(null);
    try {
      const fileId = await addChallengeTab(userId, playAlong, file);
      if (fileId) await openTool(fileId);
      else
        setFileError(
          "That's a different tab than the linked one. To use it instead, change the link and the file under Links first.",
        );
    } catch {
      setFileError("Couldn't read that file.");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className={cn("relative z-10 flex shrink-0 items-center gap-1", className)}>
      {playAlong && (
        <Button
          size='sm'
          variant='ghost'
          loading={isBusy && !isFileOpen}
          onClick={() => void sync()}
          aria-label={`Sync ${song.title}`}
          className='font-bold'>
          <AudioLines />
          Sync
        </Button>
      )}
      <Button
        size='sm'
        variant='ghost'
        onClick={() => setIsLinksOpen(true)}
        aria-label={`Links for ${song.title}`}
        // Amber: a draft, still hidden from players.
        className={cn("font-bold", playAlong?.draft && "text-amber-300")}>
        <Link2 />
        Links
      </Button>

      <PlayAlongLinksDialog
        challengeId={challengeId}
        song={isLinksOpen ? song : null}
        onClose={() => setIsLinksOpen(false)}
      />

      <Dialog open={isFileOpen} onOpenChange={setIsFileOpen}>
        <DialogContent className='flex flex-col gap-5 bg-zinc-950 sm:max-w-md'>
          <DialogHeader>
            <DialogTitle className='text-xl font-bold text-white'>
              Which file is it?
            </DialogTitle>
            <p className='text-sm text-zinc-400'>
              Pick the tab players download: {playAlong?.barCount} bars, track
              “{playAlong?.trackName}”. It goes to My Tabs and opens in the sync
              tool.
            </p>
          </DialogHeader>
          {fileError && <p className='text-sm text-amber-300'>{fileError}</p>}
          <div className='flex flex-wrap gap-2'>
            <Button loading={isBusy} onClick={() => fileRef.current?.click()}>
              <FileMusic />
              Pick the file
            </Button>
            <Button asChild variant='ghost'>
              <a href={playAlong?.tabUrl} target='_blank' rel='noopener noreferrer'>
                <ExternalLink />
                Ultimate Guitar
              </a>
            </Button>
          </div>
          <input
            ref={fileRef}
            type='file'
            accept={GP_EXTENSIONS.join(",")}
            className='hidden'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void addFile(file);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
};
