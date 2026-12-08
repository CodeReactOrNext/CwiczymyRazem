import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "assets/components/ui/dialog";
import { PlayAlongEditor } from "feature/admin/components/PlayAlongEditor";
import type { PlayAlongDraft } from "feature/admin/hooks/useAdminChallenges";
import { errorMessage } from "feature/admin/hooks/useAdminChallenges";
import { useWritePlayAlongAsAdmin } from "feature/challenges/services/playAlong.service";
import type { ChallengeSong } from "feature/challenges/types/challenge.types";
import { toast } from "sonner";

interface PlayAlongLinksDialogProps {
  challengeId: string;
  song: ChallengeSong | null;
  onClose: () => void;
}

/**
 * The admin panel's play-along editor, opened from the board's own row — for
 * the admin only, in English like the panel. Saves as the signed-in account.
 */
export const PlayAlongLinksDialog = ({
  challengeId,
  song,
  onClose,
}: PlayAlongLinksDialogProps) => {
  const write = useWritePlayAlongAsAdmin(challengeId);

  const save = async (playAlong: PlayAlongDraft | null) => {
    if (!song) return false;
    try {
      await write.mutateAsync({
        songId: song.songId,
        change: playAlong ? { action: "save", playAlong } : { action: "clear" },
      });
      toast.success(playAlong ? "Play along saved" : "Play along removed");
      return true;
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't save the play along"));
      return false;
    }
  };

  return (
    <Dialog open={!!song} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto bg-zinc-950 sm:max-w-4xl'>
        <DialogTitle className='sr-only'>
          {song ? `Play along: ${song.title}` : "Play along"}
        </DialogTitle>
        {/* Keyed on the song only: a save keeps what is on screen, the file included. */}
        {song && (
          <PlayAlongEditor
            key={song.songId}
            challengeId={challengeId}
            song={song}
            isSaving={write.isPending}
            onSave={save}
            className='bg-transparent p-0'
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
