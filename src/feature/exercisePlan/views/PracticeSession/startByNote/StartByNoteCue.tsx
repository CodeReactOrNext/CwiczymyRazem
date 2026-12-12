import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";

import { OpenAStringIcon } from "./OpenAStringIcon";
import type { StartNoteAction, StartNotePhase } from "./startByNoteStore";

interface StartByNoteCueProps {
  action: StartNoteAction;
  phase: StartNotePhase;
  /** card: two lines under the key. chip: one line beside it, on a bar. */
  size?: "card" | "chip";
  className?: string;
}

/** Says the open A string presses the key next to it, and that it is heard. */
export const StartByNoteCue = ({ action, phase, size = "card", className }: StartByNoteCueProps) => {
  const { t } = useTranslation("session");
  const isLit = phase !== "idle";

  const title = phase === "done"
    ? t(`start_note.${action}.done`)
    : phase === "hearing"
      ? size === "chip" ? t("start_note.hearing_short") : t("start_note.hearing")
      : size === "chip" ? t(`start_note.${action}.short`) : t("start_note.title");
  const detail = phase === "done"
    ? null
    : phase === "hearing" ? t("start_note.hearing_detail") : t(`start_note.${action}.detail`);

  if (size === "chip") {
    return (
      <div
        aria-live='polite'
        className={cn("flex h-12 shrink-0 items-center gap-2.5 rounded-xl bg-white/5 pl-3 pr-4", className)}>
        <OpenAStringIcon phase={phase} isWaiting className='h-5 w-[34px]' />
        <span className={cn("whitespace-nowrap text-sm font-semibold transition-colors duration-fast", isLit ? "text-emerald-300" : "text-zinc-200")}>
          {title}
        </span>
      </div>
    );
  }

  return (
    <div
      aria-live='polite'
      className={cn("flex items-center gap-3.5 rounded-xl bg-white/5 px-4 py-3 text-left", className)}>
      <OpenAStringIcon phase={phase} isWaiting />
      <span className='min-w-0'>
        <span className={cn("block text-sm font-semibold transition-colors duration-fast", isLit ? "text-emerald-300" : "text-zinc-100")}>
          {title}
        </span>
        {detail && <span className='block text-xs text-zinc-400'>{detail}</span>}
      </span>
    </div>
  );
};
