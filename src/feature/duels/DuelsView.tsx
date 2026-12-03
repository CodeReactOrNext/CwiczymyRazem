import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "assets/components/ui/tabs";
import { cn } from "assets/lib/utils";
import { Kostek } from "components/Mascot/Kostek";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import {
  tabNavListClass,
  tabNavTriggerClass,
} from "components/PageTabs/tabNav";
import { SectionHeader } from "components/SectionHeader/SectionHeader";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import {
  DuelInviteScreen,
  IncomingInviteCard,
} from "feature/duels/components/DuelInviteCard";
import { DuelJoinDialog } from "feature/duels/components/DuelJoinDialog";
import { DuelOnboarding } from "feature/duels/components/DuelOnboarding";
import {
  DuelRanking,
  DuelRankPeek,
} from "feature/duels/components/DuelRanking";
import { DuelResultScreen } from "feature/duels/components/DuelResultScreen";
import type { DuelRulesView } from "feature/duels/components/DuelRulesDialog";
import { DuelRulesDialog } from "feature/duels/components/DuelRulesDialog";
import { DuelScreen } from "feature/duels/components/DuelScreen";
import { DuelSlotTile } from "feature/duels/components/DuelSlotTile";
import { DuelStatsStrip } from "feature/duels/components/DuelStatsStrip";
import { LatestDuels, RecentDuels } from "feature/duels/components/RecentDuels";
import { DUEL_CATEGORIES } from "feature/duels/data/duelCategories";
import { DUEL_DEFAULT_LEAGUE } from "feature/duels/data/duelLeagues";
import { getDuelExercise } from "feature/duels/data/duelPool";
import {
  useCancelDuelTicket,
  useCreateDuelInvite,
  useDuelOverview,
  useJoinDuel,
  useNow,
  useWithdrawDuelInvite,
} from "feature/duels/hooks/useDuels";
import { useDuelsSeen } from "feature/duels/hooks/useDuelsSeen";
import type { DuelPickInput } from "feature/duels/services/duels.service";
import { duelErrorCode } from "feature/duels/services/duels.service";
import type { DuelJoinResult } from "feature/duels/types/duel.types";
import { DUEL_MAX_OPEN } from "feature/duels/utils/duelRules";
import type { DuelsTab } from "feature/duels/utils/duelScreens";
import {
  buildDuelSlots,
  parseDuelsTab,
  unplayedDuel,
  unseenResult,
} from "feature/duels/utils/duelScreens";
import {
  selectUserAuth,
  selectUserAvatar,
  selectUserName,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { useRouter } from "next/router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useAppSelector } from "store/hooks";

const queryParam = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : null;

/**
 * The duels page, split the Duolingo way — one thing per screen:
 *
 * - Home: the app's page banner carrying the rating, then three tabs. "Duels"
 *   is three slot tiles with one key each and the last few results; "Ranking"
 *   and "History" hold the rest.
 * - `?duel=<id>`: one running duel on its own screen (a lesson start).
 * - `?result=<id>`: a settled duel's result screen (a lesson end). A result the
 *   player hasn't seen yet is offered by a banner on Home.
 * - `?invite=<id>`: where a challenge link lands — who challenges, and Accept.
 * - The first visit, before any duel, gets three intro screens instead.
 *
 * Screens live in the URL, so the phone's back button walks back through them
 * and a notification's `?duel=` link lands on the right one.
 */
export const DuelsView = () => {
  const { t } = useTranslation("duels");
  const router = useRouter();
  const uid = useAppSelector(selectUserAuth) ?? null;
  const myName = useAppSelector(selectUserName) ?? "";
  const myAvatar = useAppSelector(selectUserAvatar) ?? "";
  const now = useNow();
  const {
    data: overview,
    isLoading,
    isError,
    isFetching,
  } = useDuelOverview(uid);
  const { seen, markResultSeen, markOnboarded } = useDuelsSeen();
  const join = useJoinDuel(uid);
  const cancel = useCancelDuelTicket(uid);
  const createInvite = useCreateDuelInvite(uid);
  const withdrawInvite = useWithdrawDuelInvite(uid);

  const [isJoinOpen, setIsJoinOpen] = useState(false);
  // A fresh dialog per opening, so the pick starts from the saved one again.
  const [joinKey, setJoinKey] = useState(0);
  const [createdInviteId, setCreatedInviteId] = useState<string | null>(null);
  const [rulesView, setRulesView] = useState<DuelRulesView | null>(null);
  const [lastJoin, setLastJoin] = useState<DuelJoinResult | null>(null);

  const tab = parseDuelsTab(router.query.tab);
  const duelParam = queryParam(router.query.duel);
  const resultParam = queryParam(router.query.result);
  const inviteParam = queryParam(router.query.invite);

  const go = (query: Record<string, string>, replace = false) => {
    const url = { pathname: "/duels", query };
    if (replace) router.replace(url, undefined, { shallow: true });
    else router.push(url, undefined, { shallow: true });
  };
  const setTab = (next: DuelsTab) =>
    go(next === "duels" ? {} : { tab: next }, true);

  const active = overview?.active ?? [];
  const recent = overview?.recent ?? [];
  // A notification's ?duel= link points at a duel that may have settled since — then it's a result.
  const openDuel = duelParam
    ? (active.find((duel) => duel.id === duelParam) ?? null)
    : null;
  const resultId = resultParam ?? (openDuel ? null : duelParam);
  const resultDuel = resultId
    ? (recent.find((duel) => duel.id === resultId) ?? null)
    : null;
  const pending = seen && overview ? unseenResult(recent, seen) : null;

  // Shown once is seen — the banner won't offer it again.
  const shownResultId = resultDuel?.id;
  useEffect(() => {
    if (shownResultId) markResultSeen(shownResultId);
  }, [shownResultId, markResultSeen]);

  const showOnboarding =
    !!overview &&
    !!seen &&
    !seen.onboarded &&
    !duelParam &&
    !resultParam &&
    !inviteParam &&
    overview.played === 0 &&
    overview.active.length === 0 &&
    overview.tickets.length === 0 &&
    overview.invitesOut.length === 0 &&
    overview.invitesIn.length === 0;

  const slots = overview ? buildDuelSlots(overview, DUEL_MAX_OPEN) : [];
  const used = slots.filter((slot) => slot.kind !== "free").length;
  const isFull = !!overview && used >= DUEL_MAX_OPEN;
  const unplayed = overview ? unplayedDuel(overview.active, now) : null;

  const joinError = join.error ?? createInvite.error;
  const joinErrorCode = joinError ? duelErrorCode(joinError) : null;
  const joinErrorText =
    joinErrorCode === "LIMIT"
      ? t("queue.error_limit", { max: DUEL_MAX_OPEN })
      : joinErrorCode === "UNPLAYED"
        ? t("queue.error_unplayed")
        : joinError
          ? t("queue.error")
          : null;

  const openJoin = () => {
    join.reset();
    createInvite.reset();
    setCreatedInviteId(null);
    setJoinKey((key) => key + 1);
    setIsJoinOpen(true);
  };
  const confirmJoin = (pick: DuelPickInput) =>
    join.mutate(pick, {
      onSuccess: (result) => {
        setIsJoinOpen(false);
        setLastJoin(result);
        // Paired on the spot: straight to the duel, like starting a lesson.
        if (result.kind === "matched") go({ duel: result.duelId });
      },
    });
  const inviteByLink = (pick: DuelPickInput) =>
    createInvite.mutate(pick, {
      onSuccess: (result) => setCreatedInviteId(result.inviteId),
    });

  const status = lastJoin
    ? lastJoin.kind === "matched"
      ? t("queue.matched")
      : t("queue.queued")
    : "";

  const dialogs = (
    <>
      <DuelJoinDialog
        key={joinKey}
        open={isJoinOpen}
        onOpenChange={setIsJoinOpen}
        initialPick={{
          categories: overview?.categories ?? [...DUEL_CATEGORIES],
          league: overview?.league ?? DUEL_DEFAULT_LEAGUE,
        }}
        waiting={overview?.waiting ?? []}
        onFind={confirmJoin}
        onInvite={inviteByLink}
        isJoining={join.isPending}
        isInviting={createInvite.isPending}
        inviteId={createdInviteId}
        errorText={joinErrorText}
      />
      <DuelRulesDialog
        view={rulesView}
        onViewChange={setRulesView}
        rating={overview?.rating ?? 0}
      />
      <p className='sr-only' role='status'>
        {status}
      </p>
    </>
  );

  const shell = (content: ReactNode) => (
    <div className={cn("flex flex-col", PAGE_CONTENT)}>
      {content}
      {dialogs}
    </div>
  );

  // ── Focused screens: no tabs, nothing else on the page ──

  if (openDuel) {
    return shell(
      <DuelScreen
        uid={uid}
        duel={openDuel}
        now={now}
        myName={myName}
        myAvatar={myAvatar}
        onSettledEarly={(duelId) => go({ result: duelId }, true)}
      />,
    );
  }

  if (resultDuel && overview) {
    return shell(
      <DuelResultScreen
        duel={resultDuel}
        overview={overview}
        onContinue={() => go(tab === "history" ? { tab } : {}, true)}
      />,
    );
  }

  // Settled a moment ago (both pressed Ready): wait for the refetch to bring it in.
  if (resultId && (isLoading || isFetching)) {
    return shell(
      <div className='mx-auto flex w-full max-w-md flex-col items-center gap-6 py-10'>
        <Skeleton className='size-28 rounded-full' />
        <Skeleton className='h-10 w-48 rounded-lg' />
        <Skeleton variant='block' className='h-24 w-full' />
      </div>,
    );
  }

  if (inviteParam) {
    return shell(
      <DuelInviteScreen
        uid={uid}
        inviteId={inviteParam}
        onAccepted={(duelId) => go({ duel: duelId }, true)}
      />,
    );
  }

  if (showOnboarding) {
    return shell(<DuelOnboarding onDone={markOnboarded} />);
  }

  // ── Home ──

  return (
    <div className='flex flex-col'>
      <HeroBanner
        eyebrow={t("hero.eyebrow")}
        title={t("hero.title")}
        subtitle={t("hero.subtitle")}
        backgroundContent={<HeroPattern />}
        rightContent={
          <DuelStatsStrip
            overview={overview}
            onEloClick={() => setRulesView("elo")}
          />
        }
      />

      {/* Horizontal padding matches the banner's, so the tabs and the tiles
          line up with the title above them. */}
      <div className={cn("flex flex-col gap-6", PAGE_CONTENT)}>
        <Tabs
          value={tab}
          onValueChange={(next) => setTab(next as DuelsTab)}
          className='space-y-8'>
          <TabsList className={tabNavListClass}>
            <TabsTrigger value='duels' className={tabNavTriggerClass}>
              {t("tabs.duels")}
            </TabsTrigger>
            <TabsTrigger value='ranking' className={tabNavTriggerClass}>
              {t("tabs.ranking")}
            </TabsTrigger>
            <TabsTrigger value='history' className={tabNavTriggerClass}>
              {t("tabs.history")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value='duels' className='mt-0'>
            <div className='grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]'>
              <div className='flex min-w-0 flex-col gap-6'>
                {isError && (
                  <p className='px-1 text-sm text-zinc-400'>{t("error")}</p>
                )}

                {pending && (
                  <div className='flex items-center gap-4 rounded-lg bg-emerald-500/10 p-4 sm:px-5'>
                    <Kostek mood='idle' className='h-11 shrink-0' />
                    <div className='min-w-0 flex-1'>
                      <p className='font-semibold text-zinc-50'>
                        {t("pending.title")}
                      </p>
                      <p className='truncate text-sm text-zinc-400'>
                        {t("pending.vs", {
                          name: pending.opponent.revealed
                            ? pending.opponent.displayName
                            : t("active.anonymous"),
                          exercise:
                            getDuelExercise(pending.exerciseId)?.title ??
                            pending.exerciseId,
                        })}
                      </p>
                    </div>
                    <Button
                      onClick={() => go({ result: pending.id })}
                      size='lg'
                      className='shrink-0'>
                      {t("pending.open")}
                    </Button>
                  </div>
                )}

                {overview?.invitesIn.map((invite) => (
                  <IncomingInviteCard
                    key={invite.id}
                    invite={invite}
                    uid={uid}
                    onAccepted={(duelId) => go({ duel: duelId })}
                  />
                ))}

                <section className='flex flex-col gap-4'>
                  <SectionHeader
                    title={t("slots.title")}
                    count={
                      overview
                        ? t("slots.used", { used, max: DUEL_MAX_OPEN })
                        : undefined
                    }
                    className='mb-0 px-1'
                  />
                  <div className='grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-5'>
                    {overview
                      ? slots.map((slot, i) => (
                          <DuelSlotTile
                            key={
                              slot.kind === "active"
                                ? slot.duel.id
                                : slot.kind === "searching"
                                  ? slot.ticketId
                                  : slot.kind === "invite"
                                    ? slot.invite.id
                                    : `free-${i}`
                            }
                            slot={slot}
                            now={now}
                            waitingOthers={overview.waitingOthers}
                            onJoin={openJoin}
                            joinDisabled={isFull || join.isPending}
                            unplayed={unplayed}
                            onCancel={(ticketId) => cancel.mutate(ticketId)}
                            isCancelling={cancel.isPending}
                            onWithdrawInvite={(inviteId) =>
                              withdrawInvite.mutate(inviteId)
                            }
                            isWithdrawing={withdrawInvite.isPending}
                          />
                        ))
                      : Array.from({ length: DUEL_MAX_OPEN }, (_, i) => (
                          <Skeleton
                            key={i}
                            variant='block'
                            className='h-[15.5rem] lg:h-[19rem]'
                          />
                        ))}
                  </div>
                </section>

                <LatestDuels feed={overview?.feed ?? []} ownDuels={recent} />

                <Button
                  variant='ghost'
                  size='lg'
                  className='w-full sm:w-auto sm:self-start xl:hidden'
                  onClick={() => setRulesView("rules")}>
                  {t("rules_short.open")}
                </Button>
              </div>

              <aside className='hidden min-w-0 flex-col gap-6 xl:flex'>
                {overview ? (
                  <DuelRankPeek
                    overview={overview}
                    uid={uid}
                    myName={myName}
                    myAvatar={myAvatar}
                    onOpenRanking={() => setTab("ranking")}
                  />
                ) : (
                  <Skeleton variant='block' className='h-60 w-full' />
                )}
                <section className='flex flex-col gap-4 rounded-lg bg-zinc-800/40 p-5 sm:p-6'>
                  <div className='flex items-center gap-4'>
                    <Kostek mood='duel' className='h-14 shrink-0' />
                    <div className='min-w-0'>
                      <p className='font-semibold text-zinc-100'>
                        {t("rules_short.first_time")}
                      </p>
                      <p className='text-sm text-zinc-400'>
                        {t("rules_short.first_time_body")}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant='ghost'
                    size='lg'
                    className='w-full'
                    onClick={() => setRulesView("rules")}>
                    {t("rules_short.open")}
                  </Button>
                </section>
              </aside>
            </div>
          </TabsContent>

          <TabsContent value='ranking' className='mt-0'>
            {overview ? (
              <DuelRanking
                overview={overview}
                uid={uid}
                myName={myName}
                myAvatar={myAvatar}
              />
            ) : (
              <Skeleton variant='block' className='h-80 w-full max-w-2xl' />
            )}
          </TabsContent>

          <TabsContent value='history' className='mt-0'>
            {overview ? (
              <RecentDuels duels={recent} />
            ) : (
              <Skeleton variant='block' className='h-80 w-full max-w-2xl' />
            )}
          </TabsContent>
        </Tabs>
      </div>
      {dialogs}
    </div>
  );
};
