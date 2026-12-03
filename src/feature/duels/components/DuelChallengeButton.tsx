import { useQueryClient } from "@tanstack/react-query";
import { Button, buttonVariants } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { DuelCategoryPicker } from "feature/duels/components/DuelCategoryPicker";
import { DuelFameLine } from "feature/duels/components/DuelInviteBits";
import { useInviteErrorText } from "feature/duels/components/DuelInviteCard";
import { DuelLeaguePicker } from "feature/duels/components/DuelLeaguePicker";
import type { DuelCategory } from "feature/duels/data/duelCategories";
import { DUEL_CATEGORIES } from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import { DUEL_DEFAULT_LEAGUE } from "feature/duels/data/duelLeagues";
import { useCreateDuelInvite } from "feature/duels/hooks/useDuels";
import { duelOverviewQueryKey } from "feature/duels/services/duels.service";
import type { DuelOverview } from "feature/duels/types/duel.types";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Swords } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAppSelector } from "store/hooks";

/**
 * "Challenge to a duel" on somebody else's profile: pick the league and the
 * groups, send.
 * The player gets a notification and answers on /duels; the duel that follows
 * is friendly — named, and no ELO at stake. Not shown on the viewer's own
 * profile, nor to a signed-out visitor.
 */
export const DuelChallengeButton = ({
  userId,
  displayName,
  className,
}: {
  userId: string;
  displayName: string;
  /** On the wrapper, so nothing takes up room when the button isn't shown. */
  className?: string;
}) => {
  const { t } = useTranslation("duels");
  const uid = useAppSelector(selectUserAuth) ?? null;
  const [isOpen, setIsOpen] = useState(false);
  const [league, setLeague] = useState<DuelLeague>(DUEL_DEFAULT_LEAGUE);
  const [categories, setCategories] = useState<DuelCategory[]>([
    ...DUEL_CATEGORIES,
  ]);
  const send = useCreateDuelInvite(uid);
  const queryClient = useQueryClient();
  const errorText = useInviteErrorText();

  if (!uid || uid === userId) return null;

  const open = () => {
    send.reset();
    // The league the player duels in, when /duels was opened this session; the middle one otherwise.
    setLeague(
      queryClient.getQueryData<DuelOverview>(duelOverviewQueryKey(uid))
        ?.league ?? DUEL_DEFAULT_LEAGUE,
    );
    setIsOpen(true);
  };

  return (
    <div className={className}>
      <Button variant='ghost' size='sm' onClick={open}>
        <Swords />
        {t("challenge.button")}
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className='flex flex-col gap-5 bg-zinc-900 sm:max-w-lg sm:p-7'>
          {send.isSuccess ? (
            <>
              <DialogTitle className='pr-12 text-xl text-zinc-50'>
                {t("challenge.sent_title")}
              </DialogTitle>
              <DialogDescription className='text-sm leading-relaxed text-zinc-300'>
                {t("challenge.sent_body", { name: displayName })}
              </DialogDescription>
              <Link
                href='/duels'
                className={cn(buttonVariants({ size: "lg" }), "w-full")}>
                {t("challenge.to_duels")}
              </Link>
            </>
          ) : (
            <>
              <DialogTitle className='pr-12 text-xl text-zinc-50'>
                {t("challenge.title", { name: displayName })}
              </DialogTitle>
              <DialogDescription className='text-sm leading-relaxed text-zinc-300'>
                {t("friendly.body")}
              </DialogDescription>
              <DuelLeaguePicker
                value={league}
                onChange={setLeague}
                disabled={send.isPending}
              />
              <div className='flex flex-col gap-3'>
                <p className='text-sm font-semibold text-zinc-200'>
                  {t("pick.label")}
                </p>
                <DuelCategoryPicker
                  value={categories}
                  onChange={setCategories}
                  disabled={send.isPending}
                />
              </div>
              <DuelFameLine />
              {send.isError && (
                <p role='alert' className='text-sm text-orange-300'>
                  {errorText(send.error)}
                </p>
              )}
              <Button
                size='lg'
                className='w-full'
                loading={send.isPending}
                onClick={() =>
                  send.mutate({ toUserId: userId, categories, league })
                }>
                {!send.isPending && <Swords />}
                {t("challenge.send")}
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
