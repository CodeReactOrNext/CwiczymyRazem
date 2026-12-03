import { Button, buttonVariants } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { Kostek } from "components/Mascot/Kostek";
import Avatar from "components/UI/Avatar";
import { useDuelPickLine } from "feature/duels/components/DuelCategoryPicker";
import {
  CopyInviteLinkButton,
  DuelFameLine,
} from "feature/duels/components/DuelInviteBits";
import {
  useAcceptDuelInvite,
  useDuelInvite,
  useWithdrawDuelInvite,
} from "feature/duels/hooks/useDuels";
import { duelErrorCode } from "feature/duels/services/duels.service";
import type { DuelInviteView } from "feature/duels/types/duel.types";
import { DUEL_MAX_OPEN } from "feature/duels/utils/duelRules";
import { useTranslation } from "hooks/useTranslation";
import { ArrowLeft, Swords } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";

/** The words for an accept that didn't go through. */
export const useInviteErrorText = () => {
  const { t } = useTranslation("duels");
  return (error: unknown): string => {
    const code = duelErrorCode(error);
    if (code === "UNPLAYED") return t("queue.error_unplayed");
    if (code === "LIMIT") return t("queue.error_limit", { max: DUEL_MAX_OPEN });
    if (code === "CLOSED" || code === "FORBIDDEN") return t("invite.closed");
    return t("queue.error");
  };
};

/**
 * A challenge sent to the viewer by name, on top of the duels page: who, what
 * they'd play, and the two answers. Accepting starts the duel straight away.
 */
export const IncomingInviteCard = ({
  invite,
  uid,
  onAccepted,
}: {
  invite: DuelInviteView;
  uid: string | null;
  onAccepted: (duelId: string) => void;
}) => {
  const { t } = useTranslation("duels");
  const accept = useAcceptDuelInvite(uid);
  const decline = useWithdrawDuelInvite(uid);
  const errorText = useInviteErrorText();
  const categoryLine = useDuelPickLine()(invite.categories, invite.league);
  const isBusy = accept.isPending || decline.isPending;

  return (
    <div className='flex flex-col gap-4 rounded-lg bg-zinc-800/40 p-4 sm:flex-row sm:items-center sm:px-5'>
      <div className='flex min-w-0 flex-1 items-center gap-4'>
        <Avatar
          avatarURL={invite.from.avatar || undefined}
          name={invite.from.displayName}
          size='sm'
          className='shrink-0'
        />
        <div className='min-w-0'>
          <p className='font-semibold text-zinc-50'>
            {t("invite.incoming", { name: invite.from.displayName })}
          </p>
          <p className='truncate text-sm text-zinc-400'>
            {categoryLine
              ? `${t("friendly.short")} · ${categoryLine}`
              : t("friendly.short")}
          </p>
          {accept.isError && (
            <p role='alert' className='mt-1 text-sm text-orange-300'>
              {errorText(accept.error)}
            </p>
          )}
        </div>
      </div>
      <div className='flex shrink-0 gap-2'>
        <Button
          variant='ghost'
          size='lg'
          disabled={isBusy}
          onClick={() => decline.mutate(invite.id)}>
          {t("invite.decline")}
        </Button>
        <Button
          size='lg'
          loading={accept.isPending}
          disabled={isBusy}
          onClick={() =>
            accept.mutate(invite.id, {
              onSuccess: (result) => {
                if (result.kind === "matched") onAccepted(result.duelId);
              },
            })
          }>
          {!accept.isPending && <Swords />}
          {t("invite.accept")}
        </Button>
      </div>
    </div>
  );
};

const BackLink = () => {
  const { t } = useTranslation("duels");
  return (
    <Link
      href='/duels'
      shallow
      aria-label={t("duel.back")}
      title={t("duel.back")}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon" }),
        "shrink-0 self-start",
      )}>
      <ArrowLeft />
    </Link>
  );
};

/**
 * Where a challenge link lands: the sender's face and name, what the duel
 * would be, and Accept. The sender opening their own link sees it as theirs
 * to pass on; a lapsed or taken one says so.
 */
export const DuelInviteScreen = ({
  uid,
  inviteId,
  onAccepted,
}: {
  uid: string | null;
  inviteId: string;
  onAccepted: (duelId: string) => void;
}) => {
  const { t } = useTranslation("duels");
  const router = useRouter();
  const { data: invite, isLoading, isError } = useDuelInvite(uid, inviteId);
  const accept = useAcceptDuelInvite(uid);
  const decline = useWithdrawDuelInvite(uid);
  const errorText = useInviteErrorText();
  const categoryLine = useDuelPickLine()(
    invite?.categories ?? [],
    invite?.league,
  );

  if (isLoading) {
    return (
      <div className='mx-auto flex w-full max-w-md flex-col items-center gap-6 py-10'>
        <Skeleton className='size-24 rounded-full' />
        <Skeleton className='h-10 w-56 rounded-lg' />
        <Skeleton variant='block' className='h-24 w-full' />
      </div>
    );
  }

  if (isError || !invite) {
    return (
      <div className='mx-auto flex w-full max-w-md flex-col gap-6 py-6'>
        <BackLink />
        <div className='flex flex-col items-center gap-5 text-center'>
          <Kostek mood='idle' className='h-24' />
          <p className='text-lg font-semibold text-zinc-100'>
            {t("invite.closed")}
          </p>
          <Link
            href='/duels'
            shallow
            className={cn(buttonVariants({ size: "lg" }), "w-full")}>
            {t("duel.back")}
          </Link>
        </div>
      </div>
    );
  }

  const isMine = invite.from.userId === uid;
  const isNamedForMe = invite.to?.userId === uid;

  return (
    <div className='mx-auto flex w-full max-w-md flex-col gap-6 py-6'>
      <BackLink />
      <div className='flex flex-col items-center gap-4 text-center'>
        <Avatar
          avatarURL={invite.from.avatar || undefined}
          name={invite.from.displayName}
          size='xl'
        />
        <div>
          <h2 className='text-2xl font-bold leading-tight text-zinc-50 [text-wrap:balance] sm:text-3xl'>
            {isMine
              ? t("invite.yours_title")
              : t("invite.incoming", { name: invite.from.displayName })}
          </h2>
          <p className='mt-2 text-sm text-zinc-400'>
            {isMine ? t("invite.link_body") : t("friendly.body")}
          </p>
        </div>
      </div>

      {categoryLine && (
        <div className='rounded-lg bg-zinc-800/40 px-5 py-4'>
          <p className='text-xs font-semibold text-zinc-500'>
            {t("pick.label")}
          </p>
          <p className='mt-1 text-sm font-medium text-zinc-200'>
            {categoryLine}
          </p>
        </div>
      )}

      {!isMine && <DuelFameLine className='justify-center' />}

      {accept.isError && (
        <p role='alert' className='text-center text-sm text-orange-300'>
          {errorText(accept.error)}
        </p>
      )}

      <div className='flex flex-col gap-3'>
        {isMine ? (
          <CopyInviteLinkButton
            inviteId={invite.id}
            variant='default'
            className='w-full'
          />
        ) : (
          <>
            <Button
              size='xl'
              className='w-full'
              loading={accept.isPending}
              disabled={accept.isPending || decline.isPending}
              onClick={() =>
                accept.mutate(invite.id, {
                  onSuccess: (result) => {
                    if (result.kind === "matched") onAccepted(result.duelId);
                  },
                })
              }>
              {!accept.isPending && <Swords />}
              {t("invite.accept")}
            </Button>
            {/* Only the player a challenge names can decline it; a link's visitor just leaves. */}
            {isNamedForMe ? (
              <Button
                variant='ghost'
                size='lg'
                className='w-full'
                disabled={accept.isPending || decline.isPending}
                onClick={() =>
                  decline.mutate(invite.id, {
                    onSuccess: () =>
                      router.replace("/duels", undefined, { shallow: true }),
                  })
                }>
                {t("invite.decline")}
              </Button>
            ) : (
              <Link
                href='/duels'
                shallow
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "w-full",
                )}>
                {t("invite.not_now")}
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
};
