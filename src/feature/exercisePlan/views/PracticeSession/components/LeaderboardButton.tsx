import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Trophy } from "lucide-react";
import { memo } from "react";

import { useExerciseStanding } from "../../../hooks/useExerciseStanding";
import type { Exercise } from "../../../types/exercise.types";
import { formatExercisePlace } from "../../../utils/exerciseLeaderboard";
import { showsLeaderboard } from "../../../utils/hasLeaderboard";
import { useSessionUI } from "../contexts/SessionUIContext";

interface LeaderboardButtonProps {
  exercise: Exercise;
  examMode?: boolean;
  /** The phone's tools drawer: a full-width key with the label on the left. */
  wide?: boolean;
}

/**
 * The exercise's board, one tap away during the session. Shows the player's
 * place once they hold a score ("#14"), the plain trophy until then.
 */
export const LeaderboardButton = memo(function LeaderboardButton({
  exercise,
  examMode = false,
  wide = false,
}: LeaderboardButtonProps) {
  const { t } = useTranslation("plans");
  const { openLeaderboard } = useSessionUI();
  const visible = showsLeaderboard(exercise) && !examMode;
  const { data: standing } = useExerciseStanding(exercise.id, visible);

  if (!visible) return null;

  const place = standing ? formatExercisePlace(standing.rank) : null;
  const label = place
    ? t("leaderboard.your_place", { place: standing!.rank })
    : t("leaderboard.title");

  return (
    <button
      type='button'
      onClick={openLeaderboard}
      title={label}
      aria-label={label}
      className={cn(
        PRESSABLE_KEY,
        "flex items-center gap-2 rounded-lg bg-zinc-800 font-medium text-zinc-300 transition-colors hover:bg-zinc-700 hover:text-zinc-100",
        wide ? "h-12 w-full justify-between px-3.5" : "h-9 px-2.5",
      )}>
      <span className='flex items-center gap-2'>
        <Trophy className='h-4 w-4 shrink-0 text-amber-400' />
        {(wide || !place) && (
          <span className='text-[13px] font-medium'>{t("leaderboard.title")}</span>
        )}
      </span>
      {place && (
        <span translate='no' className='pt-0.5 font-teko text-xl font-semibold leading-none tabular-nums text-cyan-300'>
          {place}
        </span>
      )}
    </button>
  );
});
