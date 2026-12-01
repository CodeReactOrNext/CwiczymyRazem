import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { Breadcrumbs } from "components/Breadcrumbs/Breadcrumbs";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT, PAGE_GUTTER } from "components/PageShell/PageShell";
import { PageTabs } from "components/PageTabs/PageTabs";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import { LIBRARY_HERO_CLASS, LIBRARY_TABS } from "constants/navTabs";
import roadmaps from "data/roadmaps";
import { useRoadmapPopularity } from "feature/aiCoach/hooks/useRoadmapPopularity";
import {
  firebaseGetAllUserProgress,
  firebaseUpdateUserProgress,
  type UserRoadmapProgress,
} from "feature/aiCoach/services/userProgress.service";
import {
  hasAdvancedStep,
  newlyCompletedSteps,
} from "feature/aiCoach/utils/completedSteps";
import { withPhaseChecks } from "feature/aiCoach/utils/phaseCheck";
import {
  canOpenCuratedRoadmap,
  FREE_ROADMAP_ID,
} from "feature/aiCoach/utils/roadmapAccess";
import { extractStepProgress } from "feature/aiCoach/utils/roadmapProgress";
import { flattenRoadmapSteps } from "feature/aiCoach/utils/roadmapSteps";
import { getStepStatus } from "feature/aiCoach/utils/stepStatus";
import { PlayerRoadmapsLocked } from "feature/aiCoach/view/PlayerRoadmapsLocked";
import { firebaseAddRoadmapStepLog } from "feature/logs/services/addRoadmapStepLog.service";
import { TokenWalletBar } from "feature/supporterPanel/components/TokenWalletBar";
import {
  type CatalogRoadmapEntry,
  type OwnRoadmapEntry,
  UserRoadmapsTab,
} from "feature/supporterPanel/components/UserRoadmapsTab";
import { useSupporterRoadmap } from "feature/supporterPanel/hooks/useSupporterRoadmap";
import { useSupportTeam } from "feature/supportTeam/hooks/useSupportTeam";
import { selectUserAuth } from "feature/user/store/userSlice";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import { useTranslation } from "hooks/useTranslation";
import { Lock, Map as MapIcon } from "lucide-react";
import { useRouter } from "next/router";
import posthog from "posthog-js";
import React, { useMemo, useRef, useState } from "react";
import { useAppDispatch, useAppSelector } from "store/hooks";

import type {
  Roadmap,
  RoadmapPhase,
  StaticRoadmap,
} from "../types/roadmap.types";
import { RemoveRoadmapButton } from "./RemoveRoadmapButton";
import RoadmapCard from "./RoadmapCard/RoadmapCard";
import RoadmapView from "./RoadmapView/RoadmapView";

const LEVEL_ORDER: Record<string, number> = {
  "Absolute Beginner": 0,
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
};

const progressQueryKey = (userId: string | null) =>
  ["userRoadmapProgress", userId] as const;

const sortByDifficulty = (list: StaticRoadmap[]) =>
  [...list].sort(
    (a, b) => (LEVEL_ORDER[a.level] ?? 99) - (LEVEL_ORDER[b.level] ?? 99),
  );

function mergeWithProgress(
  roadmap: StaticRoadmap,
  progress: UserRoadmapProgress | null,
  userId: string,
): Roadmap {
  return {
    ...roadmap,
    userId,
    createdAt: progress?.startedAt ?? new Date().toISOString(),
    updatedAt: progress?.updatedAt ?? new Date().toISOString(),
    phases: withPhaseChecks(
      roadmap.phases.map((phase) => ({
        ...phase,
        steps: phase.steps.map((step) => ({
          ...step,
          sessionsCompleted: progress?.stepProgress[step.id] ?? 0,
          exerciseCompleted:
            progress?.resourceProgress?.[step.id]?.exerciseCompleted ?? false,
          completedLessonIds:
            progress?.resourceProgress?.[step.id]?.completedLessonIds ?? [],
          songCompleted:
            progress?.resourceProgress?.[step.id]?.songCompleted ?? false,
          practiceSessions:
            progress?.resourceProgress?.[step.id]?.practiceSessions ?? 0,
        })),
      })),
      progress?.phaseChecks,
    ),
  };
}

/**
 * Every roadmap in one place: the curated ones, the ones the coach built for
 * the player, and the ones other players are working through.
 *
 * One list, most played first: the curated roadmaps and, for supporters, the
 * players' ones (without the badge, a pitch for them sits under the list).
 * An open roadmap takes the whole page, banner edge to edge, so the page's own
 * banner steps aside while one is open.
 *
 * `?roadmapId=` is a curated roadmap when it names one, and a player's
 * roadmap otherwise — the open step's URL and the way back from an exercise
 * or a song. `?roadmap=` is the link in a "roadmap ready" notification.
 *
 * As `variant="library"` it is the My Roadmaps tab of My Stuff: only what the
 * player is on, under the My Stuff tabs, with the builder behind the
 * supporter badge (without it, the key says why instead of opening).
 */
interface AiCoachViewProps {
  variant?: "hub" | "library";
}

const AiCoachView = ({ variant = "hub" }: AiCoachViewProps) => {
  const library = variant === "library";
  const { t } = useTranslation(["ai_coach", "supporter"]);
  const dispatch = useAppDispatch();
  const userAuth = useAppSelector(selectUserAuth);
  const userId = typeof userAuth === "string" ? userAuth : null;
  const router = useRouter();
  const queryClient = useQueryClient();

  const { isSupport, isLoading: isRosterLoading } = useSupportTeam();
  const isSupporter = isSupport(userAuth);
  // Only for the wallet in the banner and the prices in the builder — the
  // route 403s without the badge.
  const { data: board } = useSupporterRoadmap(isSupporter);
  // How many players are on each curated roadmap: the number on its card and
  // the order of the list.
  const { data: popularity, isLoading: popularityLoading } =
    useRoadmapPopularity(userId !== null);

  // The deep link is the entry point; from then on the view owns it.
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const id = router.query.roadmapId;
    return typeof id === "string" && roadmaps.some((r) => r.id === id)
      ? id
      : null;
  });
  const [linkedPlayerRoadmapId] = useState<string | null>(() => {
    const { roadmap, roadmapId } = router.query;
    if (typeof roadmap === "string") return roadmap;
    return typeof roadmapId === "string" &&
      !roadmaps.some((r) => r.id === roadmapId)
      ? roadmapId
      : null;
  });
  const [playerDetailOpen, setPlayerDetailOpen] = useState(
    () => linkedPlayerRoadmapId !== null,
  );
  const [builderOpen, setBuilderOpen] = useState(false);
  // My Roadmaps: the supporter pitch, shown when the locked key is pressed.
  const [lockedOpen, setLockedOpen] = useState(false);
  // The panel for players without the badge; a locked card scrolls to it.
  const lockedRef = useRef<HTMLDivElement>(null);

  // Steps already put in the activity log during this visit.
  const loggedStepsRef = useRef(new Set<string>());

  const progressQuery = useQuery({
    queryKey: progressQueryKey(userId),
    queryFn: () => firebaseGetAllUserProgress(userId as string),
    enabled: userId !== null,
  });
  const loadingProgress = progressQuery.isPending;
  const progressMap = useMemo(() => {
    const map: Record<string, UserRoadmapProgress> = {};
    (progressQuery.data ?? []).forEach((p) => {
      map[p.roadmapId] = p;
    });
    return map;
  }, [progressQuery.data]);

  const curated = useMemo(
    () =>
      sortByDifficulty(roadmaps).map((rm) =>
        mergeWithProgress(rm, progressMap[rm.id] ?? null, userId ?? ""),
      ),
    [progressMap, userId],
  );

  // Without the badge only the free roadmap opens, plus whatever the player
  // was already on. Until the roster is in, nothing is called locked.
  const gated = !isSupporter && !isRosterLoading;
  const isLocked = (roadmapId: string) =>
    gated &&
    !canOpenCuratedRoadmap(roadmapId, {
      isSupporter,
      started: !!progressMap[roadmapId],
    });
  const openCurated = (roadmapId: string) => {
    if (!isLocked(roadmapId)) {
      setSelectedId(roadmapId);
      return;
    }
    posthog.capture("roadmap_locked_card_click", { roadmapId });
    lockedRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // The curated roadmaps the player has sessions on: they belong in "Yours",
  // next to the ones the coach built for them.
  const startedCurated = useMemo<OwnRoadmapEntry[]>(
    () =>
      curated.flatMap((rm) => {
        const steps = flattenRoadmapSteps(rm.phases);
        if (!steps.some(({ step }) => step.sessionsCompleted > 0)) return [];
        const complete = steps.every(
          ({ step }) => getStepStatus(step) === "done",
        );
        return [
          {
            key: `curated:${rm.id}`,
            lastAt: progressMap[rm.id]?.updatedAt ?? "",
            underWay: !complete,
            render: (featured: boolean) => (
              <RoadmapCard
                roadmap={rm}
                featured={featured}
                players={popularity?.[rm.id]}
                onOpen={() => setSelectedId(rm.id)}
              />
            ),
          },
        ];
      }),
    [curated, progressMap, popularity],
  );

  // Every curated roadmap, for the list where it is sorted in with the
  // players' ones by how many are on it.
  const catalog = useMemo<CatalogRoadmapEntry[]>(
    () =>
      curated.map((rm) => ({
        key: `curated:${rm.id}`,
        level: rm.level,
        players: popularity?.[rm.id] ?? 0,
        searchText: `${rm.title} ${rm.goal}`,
        render: () => (
          <RoadmapCard
            roadmap={rm}
            players={popularity?.[rm.id]}
            locked={isLocked(rm.id)}
            freeToTry={gated && rm.id === FREE_ROADMAP_ID}
            onOpen={() => openCurated(rm.id)}
          />
        ),
      })),
    // isLocked and openCurated are rebuilt each render from the three below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [curated, popularity, gated, progressMap],
  );

  // A link to a locked roadmap lands on the list, where the panel says why.
  const selectedStaticRoadmap = useMemo(
    () =>
      roadmaps.find(
        (r) =>
          r.id === selectedId &&
          (loadingProgress ||
            !gated ||
            canOpenCuratedRoadmap(r.id, {
              isSupporter,
              started: !!progressMap[r.id],
            })),
      ) ?? null,
    [selectedId, loadingProgress, gated, isSupporter, progressMap],
  );

  const mergedRoadmap = useMemo(() => {
    if (!selectedStaticRoadmap || !userId) return null;
    return mergeWithProgress(
      selectedStaticRoadmap,
      progressMap[selectedStaticRoadmap.id] ?? null,
      userId,
    );
  }, [selectedStaticRoadmap, progressMap, userId]);

  const handlePersist = async (phases: RoadmapPhase[]) => {
    if (!userId || !selectedId) return;
    // What the map showed before this save — the last saved progress — so the
    // steps that just crossed into "done" can go to the activity log.
    const finished =
      mergedRoadmap && selectedStaticRoadmap
        ? newlyCompletedSteps(mergedRoadmap.phases, phases)
        : [];
    const advanced =
      !!mergedRoadmap && hasAdvancedStep(mergedRoadmap.phases, phases);
    const { stepProgress, resourceProgress, phaseChecks } =
      extractStepProgress(phases);
    await firebaseUpdateUserProgress(
      userId,
      selectedId,
      stepProgress,
      resourceProgress,
      phaseChecks,
    );
    if (advanced) dispatch(updateQuestProgress({ type: "roadmap_step" }));

    // Once per step per visit: ticking a step off, back on and off again
    // should not fill the feed with the same step.
    finished.forEach(({ step, phase }) => {
      const key = `${selectedId}:${step.id}`;
      if (loggedStepsRef.current.has(key)) return;
      loggedStepsRef.current.add(key);
      void firebaseAddRoadmapStepLog(userId, {
        roadmapId: selectedId,
        roadmapTitle: selectedStaticRoadmap?.title ?? "",
        phaseTitle: phase.title,
        stepId: step.id,
        stepTitle: step.title,
      });
    });

    const now = new Date().toISOString();
    queryClient.setQueryData<UserRoadmapProgress[]>(
      progressQueryKey(userId),
      (prev = []) => {
        const existing = prev.find((p) => p.roadmapId === selectedId);
        const updated: UserRoadmapProgress = {
          ...(existing ?? { roadmapId: selectedId, userId, startedAt: now }),
          stepProgress,
          resourceProgress,
          phaseChecks,
          updatedAt: now,
        };
        return existing
          ? prev.map((p) => (p.roadmapId === selectedId ? updated : p))
          : [...prev, updated];
      },
    );
  };

  /** Drop the deep link, or a refresh would reopen the roadmap. */
  const dropRoadmapQuery = () => {
    const {
      roadmap: _roadmap,
      roadmapId: _roadmapId,
      step: _step,
      ...query
    } = router.query;
    void router.replace({ pathname: router.pathname, query }, undefined, {
      shallow: true,
    });
  };

  const handleBack = () => {
    setSelectedId(null);
    dropRoadmapQuery();
  };

  const handlePlayerDetail = (open: boolean) => {
    setPlayerDetailOpen(open);
    if (
      !open &&
      (router.query.roadmap || router.query.roadmapId || router.query.step)
    ) {
      dropRoadmapQuery();
    }
  };

  // ─── A curated roadmap, open ───
  if (selectedStaticRoadmap && (loadingProgress || isRosterLoading)) {
    // Wait for saved progress to load before mounting RoadmapView — it only
    // reads its initial progress once, so mounting it with progressMap still
    // empty would make already-completed steps look forgotten.
    return (
      <div className='flex w-full flex-col'>
        <HeroBanner
          title={selectedStaticRoadmap.title}
          subtitle={t("goal", { goal: selectedStaticRoadmap.goal })}
          eyebrow={t("mastery_roadmap")}
          backgroundContent={<HeroPattern variant='ai' />}
          rightContent={<BackLink label={t("back")} onClick={handleBack} />}
        />
        <div
          className={cn("flex w-full flex-col gap-6 md:gap-8", PAGE_CONTENT)}
          aria-busy='true'>
          <Skeleton variant='block' className='h-48 md:h-56' />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} variant='block' className='h-20' />
          ))}
        </div>
      </div>
    );
  }

  if (mergedRoadmap && selectedStaticRoadmap) {
    // Taking it off My Roadmaps drops the saved progress; the roadmap stays.
    const leftCurated = () => {
      queryClient.setQueryData<UserRoadmapProgress[]>(
        progressQueryKey(userId),
        (prev = []) =>
          prev.filter((p) => p.roadmapId !== selectedStaticRoadmap.id),
      );
      handleBack();
    };
    return (
      <div className='flex w-full flex-col'>
        <HeroBanner
          title={mergedRoadmap.title}
          subtitle={t("goal", { goal: mergedRoadmap.goal })}
          eyebrow={t("mastery_roadmap")}
          backgroundContent={<HeroPattern variant='ai' />}
          rightContent={
            <div className='flex flex-wrap items-center gap-2'>
              {progressMap[selectedStaticRoadmap.id] && (
                <RemoveRoadmapButton
                  roadmapId={selectedStaticRoadmap.id}
                  action='leave'
                  onRemoved={leftCurated}
                />
              )}
              <BackLink label={t("back")} onClick={handleBack} />
            </div>
          }
        />
        <div
          className={cn("flex w-full flex-col gap-6 md:gap-8", PAGE_CONTENT)}>
          <RoadmapView
            key={selectedStaticRoadmap.id}
            roadmap={mergedRoadmap}
            initialStepId={
              typeof router.query.step === "string"
                ? router.query.step
                : undefined
            }
            onPersist={handlePersist}
          />
        </div>
      </div>
    );
  }

  // ─── The lists ───
  const openBuilder = () => {
    // Without the badge there is nothing to open: the pitch says why — above
    // the list in My Stuff, under it here.
    if (!isSupporter) {
      setLockedOpen(true);
      return;
    }
    setBuilderOpen(true);
  };

  // On Roadmaps the panel under the banner already makes the ask, so the
  // banner carries no key a player without the badge could not use.
  const createKey =
    !library && !isSupporter ? undefined : (
      <div className='flex flex-wrap items-center gap-3'>
        {library && isSupporter && board && (
          <TokenWalletBar wallet={board.wallet} />
        )}
        <Button type='button' size='lg' onClick={openBuilder}>
          {!isSupporter && !isRosterLoading && <Lock />}
          {t("supporter:panel.generate.create")}
        </Button>
      </div>
    );

  return (
    <div className='flex w-full flex-col'>
      {!playerDetailOpen && library && (
        <>
          <HeroBanner
            title={t("library.title")}
            subtitle={t("library.subtitle")}
            eyebrow={t("library.eyebrow")}
            className={LIBRARY_HERO_CLASS}
            backgroundContent={<HeroPattern />}
            rightContent={createKey}
          />
          <div className={cn(PAGE_GUTTER, "pt-6")}>
            <PageTabs
              tabs={LIBRARY_TABS}
              activeHref='/my-roadmaps'
              ariaLabel='My stuff sections'
            />
          </div>
        </>
      )}

      {!playerDetailOpen && !library && (
        <HeroBanner
          title={t("hub.title")}
          subtitle={t("hub.intro")}
          eyebrowContent={
            <Breadcrumbs
              items={[
                { label: t("practice"), href: "/timer" },
                { label: t("hub.title") },
              ]}
            />
          }
          backgroundContent={<HeroPattern variant='ai' />}
          rightContent={createKey}
        />
      )}

      <div
        className={cn(
          "flex w-full flex-col gap-6",
          !playerDetailOpen && PAGE_CONTENT,
        )}>
        {/* Without the badge: whose the rest is and why, before the list on
            Roadmaps, and behind the locked key on My Roadmaps. */}
        {!playerDetailOpen &&
          !isSupporter &&
          !isRosterLoading &&
          (!library || lockedOpen) && (
            <div ref={lockedRef} className='scroll-mt-24'>
              <PlayerRoadmapsLocked />
            </div>
          )}

        {/* Always mounted: an open player's roadmap and a generation under
            way live in it. */}
        <UserRoadmapsTab
          enabled={isSupporter}
          wallet={board?.wallet}
          variant='page'
          section={library ? "own" : "all"}
          extraOwn={startedCurated}
          extraOwnLoading={loadingProgress}
          ownEmpty={
            <EmptyState
              icon={<MapIcon />}
              title={t("hub.yours_empty_title")}
              description={t("hub.yours_empty_body")}
              action={
                <Button
                  type='button'
                  variant='ghost'
                  size='lg'
                  onClick={() => void router.push("/ai-coach")}>
                  {t("library.browse")}
                </Button>
              }
            />
          }
          catalog={catalog}
          catalogLoading={loadingProgress || popularityLoading}
          builderOpen={builderOpen}
          onBuilderOpenChange={setBuilderOpen}
          onDetailChange={handlePlayerDetail}
          initialRoadmapId={linkedPlayerRoadmapId}
        />
      </div>
    </div>
  );
};

export default AiCoachView;
