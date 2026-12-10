// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { PracticeLoadingScreen } from "feature/exercisePlan/views/PracticeSession/components/PracticeLoadingScreen";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { journeyModules } from "feature/journey/data/journeyModules";
import { accuracyToStars, firebaseCompleteJourneyStepWithStars } from "feature/journey/services/journey.service";
import { firebaseAddExamPassedLog } from "feature/logs/services/addExamPassedLog.service";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import { useRequireUserAuth } from "hooks/useRequireUserAuth";
import { useTranslation } from "hooks/useTranslation";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAppDispatch } from "store/hooks";

export default function PracticeExercisePage() {
  const router = useRouter();
  const { id, mode, bpm, stepId, moduleId } = router.query;
  const [plan, setPlan] = useState<ExercisePlan | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const userAuth = useRequireUserAuth();
  const dispatch = useAppDispatch();
  const { t } = useTranslation(["journey", "session"]);

  const isExamMode = mode === "exam";
  const examBpm = bpm ? parseInt(bpm as string, 10) : undefined;

  useEffect(() => {
    if (!router.isReady || !userAuth || !id) return;

    const exerciseId = (id as string).replace(/-/g, "_");
    const exercise = exercisesAgregat.find(ex => ex.id === exerciseId);

    if (exercise) {
      // An exam can run shorter than practice (the click drills: one minute).
      const examMinutes = isExamMode ? exercise.examTimeInMinutes : undefined;
      const dummyPlan: ExercisePlan = {
        id: `exercise-${exercise.id}`,
        title: exercise.title,
        description: `Practice session for ${exercise.title}`,
        category: exercise.category,
        difficulty: exercise.difficulty,
        exercises: [examMinutes ? { ...exercise, timeInMinutes: examMinutes } : exercise],
        createdAt: new Date(),
        updatedAt: new Date(),
        userId: userAuth,
        image: (exercise.imageUrl || "") as any,
      };
      setPlan(dummyPlan);
    } else {
      router.push("/timer/plans");
    }
  }, [id, userAuth, router, isExamMode]);

  const handleExamComplete = async (accuracy: number, onTimePct: number | null = null) => {
    const stars = accuracyToStars(accuracy, onTimePct);
    if (stars && userAuth && stepId && moduleId) {
      // A pass that didn't save must not look saved: stay here and say so, with
      // a retry on the toast, instead of going back to a path that still has
      // the step open.
      try {
        await firebaseCompleteJourneyStepWithStars(
          userAuth,
          moduleId as string,
          stepId as string,
          stars
        );
      } catch {
        toast.error(t("journey:toast.save_failed"), {
          id: "exam-save-failed",
          duration: Infinity,
          action: {
            label: t("session:try_again"),
            onClick: () => void handleExamComplete(accuracy, onTimePct),
          },
        });
        return;
      }
      toast.dismiss("exam-save-failed");
      dispatch(updateQuestProgress({ type: "journey_step" }));

      const journeyModule = journeyModules.find((m) => m.id === moduleId);
      const step = journeyModule?.stages.flatMap((s) => s.steps).find((s) => s.id === stepId);
      if (journeyModule && step) {
        // The feed entry is a bonus: the step is already saved.
        try {
          await firebaseAddExamPassedLog(
            userAuth,
            journeyModule.id,
            journeyModule.title,
            step.id,
            step.title,
            stars,
            accuracy
          );
        } catch {
          // Not critical.
        }
      }
    }
    router.push({ pathname: "/journey", query: { module: moduleId, step: stepId, examResult: stars ?? "fail", accuracy: Math.round(accuracy) } });
  };

  // Anonymous visitors get a 200 with a generic title before the client-side
  // redirect to /login runs, so this route is crawlable index bloat — it is the
  // in-app player, not a landing page (SEO audit 2026-09-05).
  const noIndex = (
    <Head>
      <meta name='robots' content='noindex, nofollow' />
    </Head>
  );

  const isDataReady = router.isReady && !!plan;

  if (!isDataReady) {
    return (
      <>
        {noIndex}
        <PracticeLoadingScreen isReady={false} />
      </>
    );
  }

  return (
    <>
      {noIndex}
      <PracticeSession
        plan={plan!}
        onClose={() => {
          if (moduleId) {
            router.push({ pathname: "/journey", query: { module: moduleId, ...(stepId ? { step: stepId } : {}), from: "session" } });
          } else if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
          } else {
            router.push("/timer/plans");
          }
        }}
        onFinish={() => {
          setIsFinishing(true);
          router.push("/report");
        }}
        isFinishing={isFinishing}
        examMode={isExamMode}
        examBpm={examBpm}
        onExamComplete={isExamMode ? handleExamComplete : undefined}
        skipExitDialog={!!moduleId}
      />
    </>
  );
}
