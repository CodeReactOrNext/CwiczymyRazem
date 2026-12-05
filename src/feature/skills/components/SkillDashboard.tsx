import { Button } from "assets/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "assets/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "assets/components/ui/tabs";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { tabNavListClass, tabNavTriggerClass } from "components/PageTabs/tabNav";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { markStepPracticed } from "feature/aiCoach/utils/roadmapEstimate";
import { CommunityExercisesTab } from "feature/communityExercises/components/CommunityExercisesTab";
import { getCommunityExerciseById, getRoadmapStepExercise, recordExerciseCompletion } from "feature/communityExercises/services/communityExerciseService";
import { communityDocId, communityToExercise } from "feature/communityExercises/utils/communityToExercise";
import { TablaturePreview } from "feature/exercisePlan/components/CreatePlanDialog/steps/SelectExercisesStep/components/TablaturePreview";
import { EarTrainingLeaderboardDialog } from "feature/exercisePlan/components/EarTrainingLeaderboardDialog";
import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { useLocalizedExercises } from "feature/exercisePlan/hooks/useLocalizedExercises";
import { type BpmProgressData,getAllBpmProgress } from "feature/exercisePlan/services/bpmProgressService";
import { generateBpmStages } from "feature/exercisePlan/utils/generateBpmStages";
import { hasExerciseProgress } from "feature/exercisePlan/utils/hasExerciseProgress";
import { hasLeaderboard as hasExerciseLeaderboard } from "feature/exercisePlan/utils/hasLeaderboard";
import { isClickAnsweredMode } from "feature/exercisePlan/utils/huntModes";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { UpgradeModal } from "feature/premium/components/UpgradeModal";
import { useSessionEntryGate } from "feature/sessionEntry/useSessionEntryGate";
import { guitarSkills } from "feature/skills/data/guitarSkills";
import { SkillRoadmapMobile } from "feature/skills/roadmap/SkillRoadmapMobile";
import { SkillRoadmapView } from "feature/skills/roadmap/SkillRoadmapView";
import type { UserSkills } from "feature/skills/skills.types";
import { getSkillLevels } from "feature/skills/utils/skillLevel";
import { selectUserAuth, selectUserInfo } from "feature/user/store/userSlice";
import { useIsCompactViewport } from "hooks/useMediaQuery";
import { useTranslation } from "hooks/useTranslation";
import { Check,ChevronRight, Ear, Lock,Mic, MousePointerClick, Network, Search, Star, Trophy, Users } from "lucide-react";
import { useRouter } from "next/router";
import { useCallback, useEffect,useMemo, useRef,useState } from "react";
import { useAppSelector } from "store/hooks";

import { ExerciseBrowseTab } from "./ExerciseBrowseTab";
import { ExerciseCheckmark } from "./ExerciseCheckmark";

export interface DashboardExercise {
  id: string;
  title: string;
  description: string;
  category: string;
  requiredSkillId: string;
  requiredLevel: number;
  rewardDescription: string;
  exercises: any[];
  unlockDescription: string;
  streakDays: number;
  intensity: string;
  shortGoal: string;
  accentColor: string;
  difficulty: string;
  tablature?: import("feature/exercisePlan/types/exercise.types").TablatureMeasure[];
  /** Set when this challenge was launched from a community exercise, so its
   * completion can be recorded for the "played"/fame tracking on that exercise. */
  communityExerciseId?: string;
  communityExerciseAuthorId?: string;
}

interface SkillDashboardProps {
  userSkills: UserSkills;
}

const DIFFICULTY_ORDER = ["beginner", "easy", "medium", "hard"];

export const SkillDashboard = ({
  userSkills,
}: SkillDashboardProps) => {
  const router = useRouter();
  const activeTab = (router.query.tab as string) || "skill-tree";
  // Only the desktop map is a fixed-height view that fills the screen. The two
  // list tabs stay an ordinary scrolling page, as does the layout around them —
  // and so does the roadmap on a phone, which is a list rather than a drawing.
  const isCompact = useIsCompactViewport();
  const isFullBleedMap = activeTab === "skill-tree" && !isCompact;

  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [selectedChallenge, setSelectedChallenge] = useState<DashboardExercise | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const [leaderboardExercise, setLeaderboardExercise] = useState<{ id: string; title: string } | null>(null);
  // Tracks whether *this page* pushed the `exerciseId` history entry (dashboard ->
  // session), so handleClose knows to pop it (browser-back-like) instead of
  // stripping the query on deep-linked sessions (?exerciseId= opened from elsewhere).
  const pushedExerciseIdRef = useRef(false);

  const { t } = useTranslation("skills");
  const userAuth = useAppSelector(selectUserAuth);
  const userInfo = useAppSelector(selectUserInfo);
  const isPremium = userInfo?.role === "pro" || userInfo?.role === "master" || userInfo?.role === "admin";
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [progressMap, setProgressMap] = useState<Map<string, BpmProgressData>>(new Map());
  const [activeDifficulty, setActiveDifficulty] = useState<string | null>(null);

  // Re-read on every return from a session, not just on mount: the session is
  // rendered by this same component, so closing it never remounts the dashboard —
  // without this the exercise the player just finished still reads as untouched
  // until a full page reload.
  useEffect(() => {
    if (!userAuth || selectedChallenge) return;
    getAllBpmProgress(userAuth).then(setProgressMap);
  }, [userAuth, selectedChallenge]);

  useEffect(() => {
    if (!router.isReady) return;
    
    const { exerciseId } = router.query;
    if (!exerciseId || typeof exerciseId !== "string") {
      // Query lost its exerciseId (browser back/forward, or handleClose's
      // replace) - close the session so the dashboard re-appears without a
      // full navigation.
      setSelectedChallenge((prev) => (prev ? null : prev));
      return;
    }
    // A community exercise — a roadmap step can point at one written for it.
    // Opened the way the Community tab opens it, under its prefixed id.
    const communityId = communityDocId(exerciseId);
    if (communityId) {
      let cancelled = false;
      // Somebody else's roadmap can point at an exercise private to its
      // author; the step it came from vouches for it on the server.
      const { roadmapId } = router.query;
      getCommunityExerciseById(communityId).then((found) =>
        found ?? (typeof roadmapId === "string" ? getRoadmapStepExercise(roadmapId, communityId) : null)
      ).then((found) => {
        if (cancelled || !found) return;
        const own = communityToExercise(found);
        setSelectedChallenge({
          id: own.id,
          title: own.title as any,
          description: own.description as any,
          category: (own.category !== 'mixed' ? own.category : 'technique') as any,
          requiredSkillId: own.relatedSkills[0] || 'general',
          requiredLevel: own.difficulty === 'hard' ? 2 : own.difficulty === 'medium' ? 1 : 0,
          rewardDescription: 'Practice complete',
          exercises: [own],
          unlockDescription: "",
          streakDays: 0,
          intensity: "medium",
          shortGoal: "",
          accentColor: "#ffffff",
          difficulty: own.difficulty,
          tablature: own.tablature,
          communityExerciseId: found.id,
          communityExerciseAuthorId: found.authorId,
        });
      }).catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    const exercise = exercisesAgregat.find(e => e.id === exerciseId);
    if (exercise) {
      const skillId = exercise.relatedSkills[0] || 'general';
      const skillData = guitarSkills.find(s => s.id === skillId);
      const category = skillData?.category || (exercise.category !== 'mixed' ? exercise.category : 'technique');

      const challengeLike: DashboardExercise = {
          id: exercise.id,
          title: exercise.title as any,
          description: exercise.description as any,
          category: category as any,
          requiredSkillId: skillId,
          requiredLevel: exercise.difficulty === 'hard' ? 2 : exercise.difficulty === 'medium' ? 1 : 0,
          rewardDescription: 'Practice complete',
          exercises: [exercise],
          unlockDescription: "",
          streakDays: 0,
          intensity: "medium",
          shortGoal: "",
          accentColor: "#ffffff",
          difficulty: exercise.difficulty,
          tablature: exercise.tablature,
      };
      setSelectedChallenge(challengeLike);
    }
  }, [router.isReady, router.query]);

  const totalXP = Object.values(userSkills.unlockedSkills).reduce((sum: number, val: number) => sum + val, 0);
  // Branches show the skill's level, not its raw points — the same level the
  // Progress → Skills tab shows.
  const skillLevels = useMemo(
    () => getSkillLevels(userSkills.unlockedSkills),
    [userSkills.unlockedSkills],
  );

  const localizedExercises = useLocalizedExercises(exercisesAgregat);
  const exercisesByCategory = useMemo(() => {
    // Play-alongs live with the songs, not on the skills page.
    return localizedExercises.filter((exercise) => !exercise.isPlayalong).reduce((acc, exercise) => {
      const skillId = exercise.relatedSkills[0] || 'general';
      const skillData = guitarSkills.find(s => s.id === skillId);
      const category = skillData?.category || (exercise.category !== 'mixed' ? exercise.category : 'technique');
      
      
      if (!acc[category]) acc[category] = {};
      if (!acc[category][skillId]) acc[category][skillId] = [];
      
      const challengeLike: DashboardExercise = {
          id: exercise.id,
          title: exercise.title as any,
          description: exercise.description as any,
          category: category as any,
          requiredSkillId: skillId,
          requiredLevel: exercise.difficulty === 'hard' ? 2 : exercise.difficulty === 'medium' ? 1 : 0,
          rewardDescription: 'Practice complete',
          exercises: [exercise],
          unlockDescription: "",
          streakDays: 0,
          intensity: "medium",
          shortGoal: "",
          accentColor: "#ffffff",
          difficulty: exercise.difficulty,
          tablature: exercise.tablature,
      };

      acc[category][skillId].push(challengeLike);
      return acc;
    }, {} as Record<string, Record<string, DashboardExercise[]>>);
  }, [localizedExercises]);

  const { filteredTree, uniqueDifficulties } = useMemo(() => {
    if (!selectedSkillId) return { filteredTree: {}, uniqueDifficulties: [] };
    const skillData = guitarSkills.find(s => s.id === selectedSkillId);
    if (!skillData) return { filteredTree: {}, uniqueDifficulties: [] };
    const category = skillData.category;
    
    const tree = {
      [category]: {
        [selectedSkillId]: exercisesByCategory[category]?.[selectedSkillId] || []
      }
    };

    const difficulties = Array.from(new Set(tree[category][selectedSkillId].map(c => c.difficulty as string)))
      .sort((a, b) => DIFFICULTY_ORDER.indexOf(a) - DIFFICULTY_ORDER.indexOf(b));

    return { filteredTree: tree, uniqueDifficulties: difficulties };
  }, [selectedSkillId, exercisesByCategory]);

  const currentDifficulty = activeDifficulty && uniqueDifficulties.includes(activeDifficulty)
    ? activeDifficulty
    : uniqueDifficulties[0] ?? null;

  useEffect(() => {
    setActiveDifficulty(null);
  }, [selectedSkillId]);

  const selectedSkillName = useMemo(() => {
    const skill = guitarSkills.find(s => s.id === selectedSkillId);
    if (!skill) return "Skill";
    return skill.name || t(`skills.${skill.id}.name` as any);
  }, [selectedSkillId, t]);

  const handleStartChallenge = useCallback((challenge: DashboardExercise) => {
    setSelectedSkillId(null);
    setSelectedChallenge(challenge);
    // Push (not replace) so the browser's Back button returns here, to the
    // dashboard, instead of leaving /profile/skills entirely.
    pushedExerciseIdRef.current = true;
    router.push(
      { pathname: router.pathname, query: { ...router.query, exerciseId: challenge.id } },
      undefined,
      { shallow: true }
    );
  }, [router]);

  const returnTo = router.query.returnTo as string | undefined;

  const handleFinish = () => {
    setIsFinishing(true);
    if (selectedChallenge?.communityExerciseId) {
      // Fire-and-forget: awards the author fame the first time this user
      // completes their exercise. Never blocks navigating to the report.
      recordExerciseCompletion(selectedChallenge.communityExerciseId);
    }
    // Finished from a roadmap step: the step hears about it on the way back.
    const backTo = markStepPracticed(returnTo, "exercise");
    router.push(backTo ? `/report?returnTo=${encodeURIComponent(backTo)}` : "/report");
  };

  const handleClose = () => {
    if (returnTo) {
      router.push(returnTo);
      return;
    }
    if (pushedExerciseIdRef.current) {
      // We pushed a history entry when opening this session from the
      // dashboard - popping it lands back there, same as the browser Back button.
      pushedExerciseIdRef.current = false;
      router.back();
      return;
    }
    setSelectedChallenge(null);
    // The session may have been auto-opened from ?exerciseId= (favorites,
    // daily quest, roadmap) without us pushing that entry. Drop the param on
    // exit instead, otherwise a refresh or the next router event reopens it.
    if (router.query.exerciseId) {
      const restQuery = { ...router.query };
      delete restQuery.exerciseId;
      router.replace({ query: restQuery }, undefined, { shallow: true });
    }
  };

  const sessionOpen = useSessionEntryGate(!!selectedChallenge);

  if (selectedChallenge && sessionOpen) {
    return (
      <div
        className={cn(
          "relative w-full bg-zinc-900/40",
          isFullBleedMap
            ? "h-full overflow-y-auto"
            : "overflow-hidden rounded-lg"
        )}>
        <div className="absolute top-6 left-6 z-[100]">
           <BackLink
            label={t("common:back") as string}
            onClick={handleClose}
           />
        </div>
        <PracticeSession
          plan={selectedChallenge as any}
          onFinish={handleFinish}
          isFinishing={isFinishing}
          onClose={handleClose}
          forceFullDuration={true}
        />
      </div>
    );
  }


  return (
    <div className={cn("flex w-full flex-col", isFullBleedMap ? "h-full" : "pb-24")}>
      <Tabs 
        value={activeTab} 
        onValueChange={(val) => router.push({ query: { ...router.query, tab: val } }, undefined, { shallow: true })} 
        className={cn("w-full", isFullBleedMap && "flex min-h-0 flex-1 flex-col")}
      >
        <div
          className={cn(
            "mx-auto w-full max-w-7xl px-4 lg:px-6",
            isFullBleedMap ? "shrink-0 pt-4" : "pt-6"
          )}>
          <TabsList className={tabNavListClass}>
            <TabsTrigger
              value="skill-tree"
              className={tabNavTriggerClass}>
              <Network className="h-4 w-4 shrink-0" />
              {/* On mobile only the active tab shows its label, so all tabs stay
                  visible at once; from sm up every label is shown. */}
              <span className={activeTab === "skill-tree" ? "inline" : "hidden sm:inline"}>Skill Tree</span>
            </TabsTrigger>
            <TabsTrigger
              value="browse"
              className={tabNavTriggerClass}>
              <Search className="h-4 w-4 shrink-0" />
              <span className={activeTab === "browse" ? "inline" : "hidden sm:inline"}>Browse Exercises</span>
            </TabsTrigger>
            <TabsTrigger
              value="community"
              className={tabNavTriggerClass}>
              <Users className="h-4 w-4 shrink-0" />
              <span className={activeTab === "community" ? "inline" : "hidden sm:inline"}>Community</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="skill-tree" className="mt-0 min-h-0 flex-1">
          {isCompact ? (
            <SkillRoadmapMobile
              progressMap={progressMap}
              skillLevels={skillLevels}
              isPremium={isPremium}
              onStartExercise={handleStartChallenge}
              onShowUpgrade={() => setShowUpgradeModal(true)}
            />
          ) : (
            <div className="h-full w-full">
              <SkillRoadmapView
                progressMap={progressMap}
                skillLevels={skillLevels}
                isPremium={isPremium}
                onStartExercise={handleStartChallenge}
                onShowUpgrade={() => setShowUpgradeModal(true)}
                onSkillClick={(id) => setSelectedSkillId(id)}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="browse" className="mt-0">
          <ExerciseBrowseTab
            progressMap={progressMap}
            isPremium={isPremium}
            onStartExercise={handleStartChallenge}
            onShowUpgrade={() => setShowUpgradeModal(true)}
            onShowLeaderboard={(id, title) => setLeaderboardExercise({ id, title })}
          />
        </TabsContent>

        <TabsContent value="community" className="mt-0">
          <CommunityExercisesTab onStartExercise={handleStartChallenge} />
        </TabsContent>
      </Tabs>

      <Sheet open={!!selectedSkillId} onOpenChange={(open) => !open && setSelectedSkillId(null)}>
          <SheetContent
            side="right"
            className="w-full sm:max-w-xl p-0 bg-zinc-950 flex flex-col rounded-l-lg overflow-hidden"
          >
            {/* Header */}
            <div className="flex-shrink-0 px-6 pt-5 pb-4">
              <SheetTitle className="text-2xl font-bold text-white tracking-tight">
                {selectedSkillName}
              </SheetTitle>
            </div>

            {uniqueDifficulties.length > 0 ? (
              <>
                {/* Difficulty tab buttons */}
                <div className="flex-shrink-0 px-6 pt-4 pb-0">
                  <SegmentedControl
                    label={selectedSkillName ?? ""}
                    selected={currentDifficulty ? [currentDifficulty] : []}
                    onSelect={setActiveDifficulty}
                    options={uniqueDifficulties.map((d) => ({
                      value: d,
                      label: d === "beginner" ? "Beginner" : d === "easy" ? "Easy" : d === "medium" ? "Medium" : "Hard",
                      count: filteredTree[Object.keys(filteredTree)[0]]?.[selectedSkillId!]?.filter(c => c.difficulty === d).length ?? 0,
                    }))}
                  />
                </div>

                {/* Scrollable exercise list */}
                <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-6 py-6 pb-16 space-y-4 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-zinc-700 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-zinc-500">
                  {(filteredTree[Object.keys(filteredTree)[0]]?.[selectedSkillId!]?.filter(c => c.difficulty === currentDifficulty) ?? []).map((challenge) => {
                    const exerciseDef = exercisesAgregat.find(e => e.id === challenge.id);
                    const isLocked = !!exerciseDef?.premium && !isPremium;
                    const progress = progressMap.get(challenge.id);
                    const bpmStages = exerciseDef?.metronomeSpeed ? generateBpmStages(exerciseDef.metronomeSpeed) : [];
                    const completedBpms = progress?.completedBpms || [];
                    const hasBpmProgress = bpmStages.length > 0 && completedBpms.length > 0;
                    const micHighScore = progress?.micHighScore;
                    const micAccuracy = progress?.micHighScoreAccuracy;
                    const earTrainingHighScore = progress?.earTrainingHighScore;
                    const clickHighScore = progress?.clickHighScore;
                    const clickAccuracy = progress?.clickHighScoreAccuracy;
                    const hasLeaderboard = hasExerciseLeaderboard(challenge) && (bpmStages.length > 0 || !!exerciseDef?.riddleConfig || isClickAnsweredMode(exerciseDef?.noteHuntConfig?.mode) || (exerciseDef?.tablature && exerciseDef.tablature.length > 0));
                    const sp = currentDifficulty === 'beginner' ? 0 : currentDifficulty === 'easy' ? 1 : currentDifficulty === 'medium' ? 2 : 3;
                    const hasBeenAttempted = hasExerciseProgress(progress);
                    const diffColor = currentDifficulty === 'beginner'
                      ? { bar: "bg-sky-500", text: "text-sky-400", badge: "bg-sky-500/10 border-sky-500/20 text-sky-400" }
                      : currentDifficulty === 'easy'
                      ? { bar: "bg-emerald-500", text: "text-emerald-400", badge: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" }
                      : currentDifficulty === 'medium'
                      ? { bar: "bg-amber-500", text: "text-amber-400", badge: "bg-amber-500/10 border-amber-500/20 text-amber-400" }
                      : { bar: "bg-rose-500", text: "text-rose-400", badge: "bg-rose-500/10 border-rose-500/20 text-rose-400" };

                    if (isLocked) {
                      return (
                        <div
                          key={challenge.id}
                          onClick={() => setShowUpgradeModal(true)}
                          className="group flex rounded-lg border border-amber-500/20 bg-zinc-900/30 overflow-hidden transition-colors cursor-pointer hover:border-amber-500/50 hover:bg-zinc-900/60 relative"
                        >
                          <div className="flex-1 min-w-0 px-5 py-4 flex flex-col gap-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-[15px] font-bold text-zinc-500 group-hover:text-zinc-400 leading-snug flex-1 transition-colors">{challenge.title}</p>
                              <div className="flex items-center gap-1.5 rounded bg-amber-500/10 px-2.5 py-0.5 ring-1 ring-amber-500/25 flex-shrink-0">
                                <Lock className="h-3 w-3 text-amber-500" />
                                <span className="text-[11px] font-bold text-amber-500">Pro</span>
                              </div>
                            </div>
                            {challenge.description && (
                              <p className="text-[13px] text-zinc-600 leading-relaxed line-clamp-2">{challenge.description}</p>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                        <div
                          key={challenge.id}
                          className={cn(
                            "group flex rounded-lg overflow-hidden transition-background relative",
                            hasBeenAttempted
                              ? "bg-zinc-900/80 hover:bg-zinc-800"
                              : "bg-zinc-900/40 hover:bg-zinc-900/70"
                          )}
                        >
                          <div className="flex-1 min-w-0 px-5 py-4 flex flex-col gap-2.5 relative z-10">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0 flex items-center gap-2.5 flex-wrap">
                              <ExerciseCheckmark done={hasBeenAttempted} />
                              <p className={cn("text-[16px] font-bold leading-snug transition-colors", hasBeenAttempted ? "text-white" : "text-zinc-300 group-hover:text-zinc-100")}>{challenge.title}</p>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => handleStartChallenge(challenge)}
                              className="shrink-0 gap-1.5"
                            >
                              <ChevronRight strokeWidth={2.5} />
                              Start
                            </Button>
                          </div>

                          {challenge.description && (
                            <p className="text-[13px] text-zinc-500 leading-relaxed line-clamp-2">{challenge.description}</p>
                          )}

                          {challenge.tablature && challenge.tablature.length > 0 && (
                            <div className="pt-1 overflow-hidden opacity-90 group-hover:opacity-100 transition-opacity">
                              <TablaturePreview measures={challenge.tablature} />
                            </div>
                          )}

                          {/* Metrics row */}
                          {(hasBpmProgress || (micHighScore != null && micHighScore > 0) || (earTrainingHighScore != null && earTrainingHighScore > 0) || (clickHighScore != null && clickHighScore > 0) || hasLeaderboard) && (
                            <div className="flex flex-wrap items-center gap-5 pt-4 mt-3">
                              {hasBpmProgress && (
                                <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-300">
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  {completedBpms.length}/{bpmStages.length} BPM
                                </div>
                              )}
                              
                              {micHighScore != null && micHighScore > 0 && (
                                <div className="flex items-center gap-2 text-[13px] font-semibold text-amber-400">
                                  <Mic className="h-4 w-4 text-amber-500/80" />
                                  <span>{micHighScore.toLocaleString()} Pts</span>
                                  {micAccuracy != null && <span className="text-amber-500/60 font-medium">({micAccuracy}%)</span>}
                                </div>
                              )}

                              {earTrainingHighScore != null && earTrainingHighScore > 0 && (
                                <div className="flex items-center gap-2 text-[13px] font-semibold text-cyan-400">
                                  <Ear className="h-4 w-4 text-cyan-400/80" />
                                  <span>{earTrainingHighScore} Pts</span>
                                </div>
                              )}

                              {clickHighScore != null && clickHighScore > 0 && (
                                <div className="flex items-center gap-2 text-[13px] font-semibold text-purple-400">
                                  <MousePointerClick className="h-4 w-4 text-purple-400/80" />
                                  <span>{clickHighScore.toLocaleString()} Pts</span>
                                  {clickAccuracy != null && <span className="text-purple-400/60 font-medium">({clickAccuracy}%)</span>}
                                </div>
                              )}

                              {hasLeaderboard && (
                                <div className="flex-1 flex justify-end">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={(e) => { e.stopPropagation(); setLeaderboardExercise({ id: challenge.id, title: challenge.title as string }); }}
                                  >
                                    <Trophy />
                                    {/* Always spelled out: a bare trophy read as decoration, and the board went unnoticed. */}
                                    <span>Leaderboard</span>
                                  </Button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-600">
                <Star size={32} className="mb-4 opacity-10" />
                <p className="text-sm font-semibold text-zinc-500">No exercises for this skill</p>
              </div>
            )}
          </SheetContent>
        </Sheet>

        {leaderboardExercise && (
          <EarTrainingLeaderboardDialog
            isOpen={!!leaderboardExercise}
            onClose={() => setLeaderboardExercise(null)}
            exerciseId={leaderboardExercise.id}
            exerciseTitle={leaderboardExercise.title}
          />
        )}

        <UpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>
  );
};
