// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { useCurrentChallenge } from "feature/challenges/hooks/useChallenges";
import { usePlayAlongStore } from "feature/challenges/services/playAlong.service";
import { isChallengeLive } from "feature/challenges/utils/challengeMonth";
import { isPlayAlongReady } from "feature/challenges/utils/playAlong";
import { canEditPlayAlong } from "feature/challenges/utils/playAlongEditors";
import type { Exercise, ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { PracticeLoadingScreen } from "feature/exercisePlan/views/PracticeSession/components/PracticeLoadingScreen";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { selectUserInfo } from "feature/user/store/userSlice";
import { useRequireUserAuth } from "hooks/useRequireUserAuth";
import { useTranslation } from "hooks/useTranslation";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useMemo, useState } from "react";
import { useAppSelector } from "store/hooks";

const BACK = "/challenges";

/**
 * One play-along run of a board song: the Guitar Pro file the player picked in
 * the board's Play along dialog, over the song's YouTube backing, at the
 * video's own tempo. The file only lives in the browser (usePlayAlongStore), so
 * opened without one — a reload, a shared link — or for a board that is no
 * longer live, it goes back to the board. The admin also plays drafts, on
 * trial, and may fix the video's start during the run.
 */
export default function ChallengePlayAlongPage() {
  const router = useRouter();
  const userAuth = useRequireUserAuth();
  const { t } = useTranslation("challenges");
  const songId = typeof router.query.songId === "string" ? router.query.songId : null;
  const picked = usePlayAlongStore((state) => state.file);
  const { data: challenge, isLoading } = useCurrentChallenge();
  const [isFinishing, setIsFinishing] = useState(false);
  const isAdmin = canEditPlayAlong(userAuth, useAppSelector(selectUserInfo)?.role);

  const song = challenge?.songs.find((entry) => entry.songId === songId);
  const playAlong = isPlayAlongReady(song?.playAlong) || isAdmin ? song?.playAlong : undefined;
  const isPlayable =
    !!challenge &&
    isChallengeLive(challenge.id) &&
    !!playAlong &&
    !!picked &&
    picked.songId === songId &&
    picked.challengeId === challenge.id;

  useEffect(() => {
    if (!router.isReady || isLoading || isPlayable) return;
    router.replace(BACK);
  }, [router, router.isReady, isLoading, isPlayable]);

  const plan = useMemo<ExercisePlan | null>(() => {
    if (!isPlayable || !challenge || !song || !playAlong || !picked || !userAuth) return null;
    const title = `${song.artist} — ${song.title}`;
    const exercise: Exercise = {
      id: `challenge-${challenge.id}-${song.songId}`,
      title,
      description: t("play_along.session_description", "Play along to the recording, start to finish."),
      difficulty: "medium",
      category: "mixed",
      // One pass of the tab at the video's tempo — the run is the whole song.
      timeInMinutes: playAlong.durationSec / 60,
      instructions: [
        t("play_along.session_instruction", "Count-in, then play the whole song along with the video."),
      ],
      tips: [],
      metronomeSpeed: { min: playAlong.bpm, max: playAlong.bpm, recommended: playAlong.bpm },
      relatedSkills: [],
    };
    return {
      id: `challenge-${challenge.id}-${song.songId}`,
      title: t("play_along.session_title", "Play along"),
      description: exercise.description,
      category: exercise.category,
      difficulty: exercise.difficulty,
      exercises: [exercise],
      createdAt: new Date(),
      updatedAt: new Date(),
      userId: userAuth,
      image: null,
      challenge: {
        challengeId: challenge.id,
        songId: song.songId,
        youtubeId: playAlong.youtubeId,
        trackIndex: picked.trackIndex,
        fingerprint: picked.fingerprint,
        offsetMs: playAlong.offsetMs,
        bpm: playAlong.bpm,
        durationSec: playAlong.durationSec,
        tempoAnchors: playAlong.tempoAnchors,
        isTrial: !!playAlong.draft,
        canAdjustSync: isAdmin,
      },
    };
  }, [isPlayable, challenge, song, playAlong, picked, userAuth, isAdmin, t]);

  // Held as first built: a sync saved from inside the run rewrites the board,
  // and a new plan mid-run would restart the session under the player.
  const [runPlan, setRunPlan] = useState<ExercisePlan | null>(null);
  if (!runPlan && plan) setRunPlan(plan);

  const backToBoard = () => {
    router.push(BACK);
  };

  // The in-app player, not a landing page — keep it out of the index.
  const noIndex = (
    <Head>
      <meta name='robots' content='noindex, nofollow' />
    </Head>
  );

  if (!router.isReady || !runPlan || !picked) {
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
        plan={runPlan}
        rawGpFile={picked.file}
        onClose={backToBoard}
        onFinish={() => {
          setIsFinishing(true);
          backToBoard();
        }}
        isFinishing={isFinishing}
      />
    </>
  );
}
