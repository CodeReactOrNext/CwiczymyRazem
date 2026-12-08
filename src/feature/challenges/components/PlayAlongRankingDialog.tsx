import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import Avatar from "components/UI/Avatar";
import type {
  ChallengePlayAlongRun,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import { useTranslation } from "hooks/useTranslation";
import { Trophy } from "lucide-react";

interface PlayAlongRankingDialogProps {
  song: ChallengeSong | null;
  /** This song's runs, best first (rankPlayAlongRuns). */
  runs: ChallengePlayAlongRun[];
  currentUserId: string | null;
  onClose: () => void;
}

/**
 * One board song's play-along ranking: everyone's best run at full speed. Its
 * own table — the board's points and fame stay with recordings.
 */
export const PlayAlongRankingDialog = ({
  song,
  runs,
  currentUserId,
  onClose,
}: PlayAlongRankingDialogProps) => {
  const { t } = useTranslation("challenges");

  return (
    <Dialog open={!!song} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='flex flex-col bg-zinc-950 sm:max-w-xl'>
        <DialogHeader className='mb-1'>
          <DialogTitle className='text-xl font-bold text-white'>
            {t("play_along.ranking_title")}
          </DialogTitle>
          <p translate='no' className='text-sm font-medium text-zinc-500'>
            {song?.title} · {song?.artist}
          </p>
        </DialogHeader>

        <div className='-mx-2 max-h-[70vh] min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pt-2'>
          {runs.map((run, index) => {
            const isMine = run.userId === currentUserId;
            return (
              <div
                key={run.userId}
                className={cn(
                  "flex items-center gap-4 rounded-lg px-4 py-3",
                  isMine ? "bg-cyan-500/10" : "bg-zinc-800/40",
                )}>
                <span className='w-6 shrink-0 text-right text-sm font-bold tabular-nums text-zinc-500'>
                  {index + 1}
                </span>
                <Avatar
                  size='xs'
                  name={run.userName || "?"}
                  avatarURL={run.userAvatarUrl || undefined}
                />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-sm font-bold text-white'>
                    {run.userName}
                    {isMine && (
                      <span className='ml-2 font-bold text-cyan-300'>{t("runs.you")}</span>
                    )}
                  </span>
                  <span className='block text-xs font-medium text-zinc-500'>
                    {t(run.runs === 1 ? "play_along.runs_one" : "play_along.runs", { count: run.runs })}
                  </span>
                </span>
                <span className='shrink-0 text-lg font-bold tabular-nums text-white'>
                  {run.bestAccuracy.toFixed(1)}%
                </span>
              </div>
            );
          })}

          {runs.length === 0 && (
            <EmptyState size='compact' icon={<Trophy />} title={t("play_along.ranking_empty")} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
