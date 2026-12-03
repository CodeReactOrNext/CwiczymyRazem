import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "assets/components/ui/dialog";
import { DuelCategoryPicker } from "feature/duels/components/DuelCategoryPicker";
import {
  CopyInviteLinkButton,
  DuelFameLine,
} from "feature/duels/components/DuelInviteBits";
import { DuelLeaguePicker } from "feature/duels/components/DuelLeaguePicker";
import {
  duelCategoryNeedsMic,
  sharedDuelCategories,
} from "feature/duels/data/duelCategories";
import type { DuelPickInput } from "feature/duels/services/duels.service";
import type { DuelWaitingPick } from "feature/duels/types/duel.types";
import { useTranslation } from "hooks/useTranslation";
import { Mic, Swords, UserPlus } from "lucide-react";
import { useState } from "react";

interface DuelJoinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pick saved last time (the league from onboarding before the first) — the dialog starts from it. */
  initialPick: DuelPickInput;
  /** What each waiting player picked, the viewer's own tickets left out. */
  waiting: DuelWaitingPick[];
  onFind: (pick: DuelPickInput) => void;
  onInvite: (pick: DuelPickInput) => void;
  isJoining: boolean;
  isInviting: boolean;
  /** Set once a link challenge was made — the dialog then hands out its link. */
  inviteId: string | null;
  errorText: string | null;
}

/**
 * The one step before a duel starts: the player's league and what they are up
 * for, whether that
 * starts a duel now or waits in the queue, what it pays, and the mic rule when
 * a mic group is picked — said here, right before the commitment, instead of
 * sitting on the page all the time. A friend can be challenged by link from
 * here too. Mount it with a fresh `key` per opening, so the pick starts over.
 */
export const DuelJoinDialog = ({
  open,
  onOpenChange,
  initialPick,
  waiting,
  onFind,
  onInvite,
  isJoining,
  isInviting,
  inviteId,
  errorText,
}: DuelJoinDialogProps) => {
  const { t } = useTranslation("duels");
  const [league, setLeague] = useState(initialPick.league);
  const [categories, setCategories] = useState(initialPick.categories);
  const pick: DuelPickInput = { league, categories };
  const matching = waiting.filter(
    (theirs) =>
      theirs.league === league &&
      sharedDuelCategories(theirs.categories, categories).length > 0,
  ).length;
  const needsMic = categories.some(duelCategoryNeedsMic);
  const isBusy = isJoining || isInviting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='flex flex-col gap-5 bg-zinc-900 sm:max-w-lg sm:p-7'>
        {inviteId ? (
          <>
            <DialogTitle className='pr-12 text-xl text-zinc-50'>
              {t("invite.link_title")}
            </DialogTitle>
            <DialogDescription className='text-sm leading-relaxed text-zinc-300'>
              {t("invite.link_body")}
            </DialogDescription>
            <CopyInviteLinkButton
              inviteId={inviteId}
              variant='default'
              size='lg'
              className='w-full'
            />
            <Button
              variant='ghost'
              size='lg'
              className='w-full'
              onClick={() => onOpenChange(false)}>
              {t("invite.done")}
            </Button>
          </>
        ) : (
          <>
            <DialogTitle className='pr-12 text-xl text-zinc-50'>
              {t("join.title")}
            </DialogTitle>
            <DialogDescription className='text-sm leading-relaxed text-zinc-300'>
              {matching > 0
                ? t("join.waiting", { count: matching })
                : t("join.nobody")}
            </DialogDescription>

            <DuelLeaguePicker
              value={league}
              onChange={setLeague}
              disabled={isBusy}
            />

            <div className='flex flex-col gap-3'>
              <p className='text-sm font-semibold text-zinc-200'>
                {t("pick.label")}
              </p>
              <DuelCategoryPicker
                value={categories}
                onChange={setCategories}
                disabled={isBusy}
              />
            </div>

            {needsMic && (
              <p className='flex items-start gap-3 rounded-lg bg-zinc-800/60 px-4 py-3 text-sm leading-relaxed text-zinc-300'>
                <Mic size={16} className='mt-0.5 shrink-0 text-cyan-400' />
                {t("queue.mic")}
              </p>
            )}

            <DuelFameLine />

            {errorText && (
              <p role='alert' className='text-sm text-orange-300'>
                {errorText}
              </p>
            )}

            <div className='flex flex-col gap-3'>
              <Button
                size='lg'
                onClick={() => onFind(pick)}
                loading={isJoining}
                disabled={isBusy}
                className='w-full'>
                {!isJoining && <Swords />}
                {isJoining ? t("queue.joining") : t("join.confirm")}
              </Button>
              <Button
                variant='ghost'
                size='lg'
                onClick={() => onInvite(pick)}
                loading={isInviting}
                disabled={isBusy}
                className='w-full'>
                {!isInviting && <UserPlus />}
                {t("invite.by_link")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
