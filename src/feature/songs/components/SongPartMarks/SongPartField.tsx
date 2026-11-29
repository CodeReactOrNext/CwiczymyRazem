import { PRESSABLE_KEY } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { cn } from "assets/lib/utils";
import { PART_META } from "feature/songs/components/SongPartMarks/SongPartMarks";
import type { SongPart } from "feature/songs/types/songs.type";
import {
  countPlayableSteps,
  isPartCovered,
  SONG_PART_ORDER,
  toggleSongPart,
} from "feature/songs/utils/songParts.utils";
import { useTranslation } from "hooks/useTranslation";
import { Check } from "lucide-react";

interface SongPartFieldProps {
  parts: SongPart[];
  onChange: (parts: SongPart[]) => void;
  className?: string;
}

/**
 * The "I can play this" marks of a song as one field that reads like a
 * sentence — "Riff", "Riff + Solo", "Whole song" — with three steps showing
 * how far the song is from done. Opens a list to mark the parts. Used on the
 * board rows, where three bare icons said too little.
 */
export const SongPartField = ({ parts, onChange, className }: SongPartFieldProps) => {
  const { t } = useTranslation("songs");
  const steps = countPlayableSteps(parts);

  const summary = parts.includes("wholeSong")
    ? t("parts.wholeSong.label", PART_META.wholeSong.label)
    : [
        parts.includes("riff") && t("parts.riff.short", "Riff"),
        parts.includes("solo") && t("parts.solo.label", PART_META.solo.label),
      ]
        .filter(Boolean)
        .join(" + ");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type='button'
          aria-label={`${t("parts.can_play")}: ${summary || t("parts.none")}`}
          className={cn(
            PRESSABLE_KEY,
            "flex h-[30px] items-center gap-2.5 whitespace-nowrap rounded-lg bg-zinc-800 px-3 text-[13px] font-semibold transition-colors duration-base focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            summary ? "text-zinc-100" : "text-zinc-500 hover:text-zinc-300",
            className,
          )}>
          <span aria-hidden className='flex gap-[3px]'>
            {SONG_PART_ORDER.map((part, index) => (
              <span
                key={part}
                className={cn(
                  "h-2 w-2 rounded-[3px]",
                  index < steps ? "bg-emerald-400" : "bg-zinc-600",
                )}
              />
            ))}
          </span>
          {summary || t("parts.none")}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='w-[280px] p-1.5'>
        {SONG_PART_ORDER.map((part) => {
          const isCovered = isPartCovered(parts, part);
          const isOn = isCovered || parts.includes(part);
          return (
            <DropdownMenuItem
              key={part}
              role='menuitemcheckbox'
              aria-checked={isOn}
              // The list stays open: marking riff and solo is two taps in a row.
              onSelect={(event) => {
                event.preventDefault();
                const next = toggleSongPart(parts, part);
                if (next !== parts) onChange(next);
              }}
              className={cn(
                "cursor-pointer items-start gap-3 rounded-md px-2.5 py-2.5",
                isCovered && "cursor-default opacity-50",
              )}>
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px]",
                  isOn ? "bg-emerald-400 text-zinc-950" : "bg-zinc-700",
                )}>
                {isOn && <Check className='h-3 w-3' strokeWidth={3.5} />}
              </span>
              <span className='min-w-0'>
                <span className='block text-[13px] font-semibold text-zinc-100'>
                  {t(`parts.${part}.label`, PART_META[part].label)}
                </span>
                <span className='mt-0.5 block text-xs leading-snug text-zinc-400'>
                  {isCovered ? t("parts.covered") : t(`parts.${part}.hint`, PART_META[part].hint)}
                </span>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
