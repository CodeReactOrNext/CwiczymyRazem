import { useQueryClient } from "@tanstack/react-query";
import { PRESSABLE_KEY } from "assets/components/ui/button";
import { chipVariants } from "assets/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { voteSongTuning } from "feature/songs/services/songTuning.service";
import type { Song } from "feature/songs/types/songs.type";
import {
  getSharedSongTuning,
  getSongTuningPreset,
  isSongTuningId,
  SONG_TUNING_OPTIONS,
  songTuningLabel,
  type SongTuningVotes,
} from "feature/songs/utils/songTuning";
import { useTranslation } from "hooks/useTranslation";
import { Check, Guitar, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GUITAR_STRING_COUNTS } from "utils/audio/tunings";

interface SongTuningChipProps {
  song: Song;
  /** The tuning this player marked for the song; null = none, so the shared one (if any). */
  ownTuningId: string | null | undefined;
  /** Called after a vote, which the server already stored as the player's own tuning. */
  onOwnTuningChange: (tuningId: string | null, options?: { saved?: boolean }) => Promise<void>;
}

interface Shared {
  songId: string;
  tuning: string | undefined;
  tuningVotes: SongTuningVotes | undefined;
}

interface TuningPickerProps {
  song: Song;
  effectiveId: string | null;
  ownId: string | null;
  onVoted: (tuningId: string, tuning: string | null, tuningVotes: SongTuningVotes) => Promise<void>;
  onDone: () => void;
}

/** Mounted only while the dialog is open, so the string tab starts on the song's tuning. */
const TuningPicker = ({ song, effectiveId, ownId, onVoted, onDone }: TuningPickerProps) => {
  const { t } = useTranslation("songs");
  const [stringTab, setStringTab] = useState(
    String(effectiveId ? getSongTuningPreset(effectiveId).stringCount : 6)
  );
  const [saving, setSaving] = useState<string | null>(null);

  // Every pick is a vote: it marks the player's tuning and counts toward the song's.
  const pick = async (tuningId: string) => {
    if (tuningId === ownId) {
      onDone();
      return;
    }
    setSaving(tuningId);
    try {
      const result = await voteSongTuning(song.id, tuningId);
      await onVoted(tuningId, result.tuning, result.tuningVotes);
      onDone();
    } catch (error) {
      console.error("Error saving song tuning:", error);
      toast.error(t("tuning.save_failed"));
    } finally {
      setSaving(null);
    }
  };

  const visibleOptions = SONG_TUNING_OPTIONS.filter(
    (option) => option.stringCount === Number(stringTab)
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("tuning.title")}</DialogTitle>
      </DialogHeader>
      <SegmentedControl
        label={t("tuning.strings")}
        selected={[stringTab]}
        onSelect={setStringTab}
        options={GUITAR_STRING_COUNTS.map((count) => ({
          value: String(count),
          label: t("tuning.string_count", { count }),
        }))}
      />
      <div className='grid grid-cols-1 gap-2 xsm:grid-cols-2'>
        {visibleOptions.map((option) => {
          const isSelected = option.id === effectiveId;
          return (
            <button
              key={option.id}
              type='button'
              disabled={saving !== null}
              onClick={() => pick(option.id)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg p-3 text-left transition-colors disabled:cursor-default",
                isSelected
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-zinc-900/40 text-zinc-300 hover:bg-zinc-800/60",
              )}>
              <span className='min-w-0'>
                <span className='block text-sm font-semibold'>{option.name}</span>
                <span className='block text-xs text-zinc-500'>{option.notation}</span>
              </span>
              {saving === option.id ? (
                <Loader2 className='h-4 w-4 shrink-0 animate-spin' />
              ) : (
                isSelected && <Check className='h-4 w-4 shrink-0' />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
};

/**
 * The tuning chip in a song's header, beside its genre. Nothing asks for a
 * tuning up front and none is assumed: a song shows the tuning most players
 * marked, or "Set tuning" until anyone does. Marking one here is a vote, and
 * the player sees their own pick from then on.
 */
export const SongTuningChip = ({ song, ownTuningId, onOwnTuningChange }: SongTuningChipProps) => {
  const { t } = useTranslation("songs");
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  // A vote answers with the song's new shared tuning before the song lists
  // refetch; kept per song so another song never shows this one's result.
  const [voted, setVoted] = useState<Shared | null>(null);
  const shared: Shared =
    voted?.songId === song.id
      ? voted
      : { songId: song.id, tuning: song.tuning, tuningVotes: song.tuningVotes };

  const sharedId = getSharedSongTuning(shared);
  const ownId = isSongTuningId(ownTuningId) ? ownTuningId : null;
  const effectiveId = ownId ?? sharedId;

  const handleVoted = async (tuningId: string, tuning: string | null, tuningVotes: SongTuningVotes) => {
    setVoted({ songId: song.id, tuning: tuning ?? undefined, tuningVotes });
    await onOwnTuningChange(tuningId, { saved: true });
    queryClient.invalidateQueries({ queryKey: ["songs"] });
    queryClient.invalidateQueries({ queryKey: ["user-songs"] });
  };

  return (
    <>
      <button
        type='button'
        onClick={() => setIsOpen(true)}
        aria-label={
          effectiveId
            ? t("tuning.change_aria", { tuning: songTuningLabel(effectiveId) })
            : t("tuning.set")
        }
        className={cn(
          PRESSABLE_KEY,
          chipVariants({ color: effectiveId ? "amber" : "gray", size: "sm" }),
          "border-b-2",
        )}>
        {effectiveId ? <Guitar className='h-3 w-3' aria-hidden /> : <Plus className='h-3 w-3' aria-hidden />}
        {effectiveId ? songTuningLabel(effectiveId) : t("tuning.set")}
      </button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className='sm:max-w-md'>
          {isOpen && (
            <TuningPicker
              song={song}
              effectiveId={effectiveId}
              ownId={ownId}
              onVoted={handleVoted}
              onDone={() => setIsOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
