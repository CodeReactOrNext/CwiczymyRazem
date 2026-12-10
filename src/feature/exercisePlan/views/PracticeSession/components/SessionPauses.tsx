import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { Kostek } from "components/Mascot/Kostek";
import { useTranslation } from "hooks/useTranslation";
import { playChime } from "lib/uiSounds/uiSounds";
import { useEffect } from "react";

import { formatClock } from "../../../utils/rests";
import { useCountdown } from "../hooks/useCountdown";
import { Strip } from "./SessionVerdict";

const CLOCK = "pt-[0.1em] font-teko font-semibold leading-[0.8] tabular-nums";

/** G5 then D6: the bell that says the break is up. */
const BREAK_OVER = [
  { freq: 783.99, at: 0, length: 0.4 },
  { freq: 1174.66, at: 0.16, length: 0.8 },
];
const BREAK_OVER_GAIN = 0.08;

/** A rest between two rounds, over the tab: the seconds left, readable from the couch. */
export const RestPanel = ({ endsAt }: { endsAt: number }) => {
  const { t } = useTranslation("session");
  const left = useCountdown(endsAt);

  return (
    <div className='absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 duration-base animate-in fade-in shortwide:gap-1'>
      <p className='text-lg font-semibold text-zinc-300 shortwide:text-sm'>{t("rests.title")}</p>
      <p role='timer' className={cn(CLOCK, "text-[10rem] text-zinc-50 shortwide:text-8xl")}>{formatClock(left)}</p>
    </div>
  );
};

interface RestStripProps {
  /** The round that comes after the rest. */
  round: number;
  rounds: number;
  onSkip: () => void;
}

export const RestStrip = ({ round, rounds, onSkip }: RestStripProps) => {
  const { t } = useTranslation("session");
  return (
    <Strip tone='plain' title={t("rests.title")} detail={t("rests.next_round", { round, rounds })}>
      <Button size='lg' onClick={onSkip}>{t("rests.skip")}</Button>
    </Strip>
  );
};

/** The break between two exercises: it runs down, and then waits for the player. */
export const BreakPanel = ({ endsAt }: { endsAt: number }) => {
  const { t } = useTranslation("session");
  const left = useCountdown(endsAt);
  const isOver = left === 0;

  // Nothing is played during a break, so nothing can be heard as a note.
  useEffect(() => {
    if (isOver) playChime(BREAK_OVER, BREAK_OVER_GAIN);
  }, [isOver]);

  return (
    <div className='absolute inset-0 z-30 flex flex-col items-center justify-center gap-8 overflow-hidden bg-zinc-950 duration-slow animate-in fade-in shortwide:flex-row shortwide:gap-10'>
      <Kostek mood='chill' className='h-44 shrink-0 shortwide:h-28' />
      <div className='flex flex-col items-center gap-3 shortwide:gap-1'>
        <p className='text-lg font-semibold text-zinc-300 shortwide:text-sm'>
          {isOver ? t("break.over") : t("break.title")}
        </p>
        <p role='timer' className={cn(CLOCK, "text-[12rem] shortwide:text-8xl", isOver ? "text-emerald-300" : "text-zinc-50")}>
          {formatClock(left)}
        </p>
      </div>
    </div>
  );
};

interface BreakStripProps {
  nextTitle: string;
  onMoreTime: () => void;
  onContinue: () => void;
}

export const BreakStrip = ({ nextTitle, onMoreTime, onContinue }: BreakStripProps) => {
  const { t } = useTranslation("session");
  return (
    <Strip tone='plain' title={t("break.title")} detail={t("verdict.next", { title: nextTitle })}>
      <Button variant='secondary' size='lg' onClick={onMoreTime}>{t("break.more")}</Button>
      {/* Focused, as on a run's own strip: Space and Enter carry on. */}
      <Button size='lg' autoFocus onClick={onContinue}>{t("verdict.continue")}</Button>
    </Strip>
  );
};
