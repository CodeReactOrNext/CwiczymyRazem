// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { BackLink } from "components/BackLink/BackLink";
import { markStepPracticed } from "feature/aiCoach/utils/roadmapEstimate";
import { tabBackingKey } from "feature/backingTrack/utils/tabBackingKey";
import type { Exercise, ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { PracticeLoadingScreen } from "feature/exercisePlan/views/PracticeSession/components/PracticeLoadingScreen";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { isSongPackTab } from "feature/songPack/utils/songPackFiles";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { ensureSongIsLearning } from "feature/songs/services/udateSongStatus";
import { fetchGpFileAsFile, resolveUserGpFileUrl } from "feature/songs/services/userGpFiles.service";
import {
  getUserSongProgress,
  type UserSongProgress,
} from "feature/songs/services/userSongProgress.service";
import type { Song } from "feature/songs/types/songs.type";
import { parseArrangement } from "feature/songs/utils/arrangements.utils";
import { resolveSongsReturnPath } from "feature/songs/utils/songsReturnPath";
import { selectUserAuth, selectUserAvatar } from "feature/user/store/userSlice";
import { doc, getDoc } from "firebase/firestore";
import { Music } from "lucide-react";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useAppSelector } from "store/hooks";
import { withAuthInitialProps } from "utils/auth/authInitialProps";
import { db } from "utils/firebase/client/firebase.utils";

type PageState =
  | { status: "loading" }
  | { status: "ready"; song: Song; plan: ExercisePlan; rawGpFile: File | undefined; progress: UserSongProgress | null }
  | { status: "error"; message: string };

export default function SongPracticePage() {
  const router = useRouter();
  const { songId } = router.query;
  const arrangement = parseArrangement(router.query.arrangement);
  const userId = useAppSelector(selectUserAuth);
  const userAvatar = useAppSelector(selectUserAvatar);

  const [pageState, setPageState] = useState<PageState>({ status: "loading" });
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    if (!songId || typeof songId !== "string" || !userId) return;

    const load = async () => {
      setPageState({ status: "loading" });
      try {
        // Fetch song and progress in parallel
        const [songSnap, progress] = await Promise.all([
          getDoc(doc(db, "songs", songId)),
          getUserSongProgress(userId, songId),
        ]);

        if (!songSnap.exists()) {
          setPageState({ status: "error", message: "Song not found." });
          return;
        }

        const song = { id: songSnap.id, ...songSnap.data() } as Song;

        // Download attached GP file if present
        let rawGpFile: File | undefined;
        if (progress?.gpFileId && progress.gpFileName) {
          try {
            // Null for a desktop-only file opened outside that desktop app.
            const downloadUrl = await resolveUserGpFileUrl(userId, progress.gpFileId);
            if (downloadUrl) {
              rawGpFile = await fetchGpFileAsFile(downloadUrl, progress.gpFileName);
            }
          } catch {
            // GP file fetch failed — continue without it
          }
        }

        // A song package's tab plays over the package's own recording, and the
        // recording only sounds like itself at the tempo it was played at — so
        // that is where the metronome starts, rather than at a stock 120.
        let recordingTempo: number | null = null;
        if (rawGpFile && isSongPackTab(rawGpFile.name)) {
          try {
            recordingTempo = (await parseTabFile(rawGpFile)).tempo;
          } catch {
            // The session reports an unreadable tab itself.
          }
        }

        const exercise: Exercise = {
          id: `song-${songId}`,
          title: song.title,
          description: song.artist,
          difficulty: "medium",
          category: "mixed",
          timeInMinutes: 10,
          instructions: [],
          tips: [],
          metronomeSpeed: {
            min: 40,
            max: Math.max(240, recordingTempo ?? 0),
            recommended: recordingTempo ?? 120,
          },
          relatedSkills: [],
          imageUrl: song.coverUrl || null,
        };

        const plan: ExercisePlan = {
          id: `song-practice-${songId}-${Date.now()}`,
          title: song.title,
          difficulty: "medium",
          description: song.artist,
          category: "mixed",
          exercises: [exercise],
          userId: "system",
          image: null,
          // The tab's recording plays under the song: it and its sync belong
          // to the tab, set up in My Tabs.
          ...(rawGpFile && progress?.gpFileId ? { tabBackingKey: tabBackingKey(progress.gpFileId) } : {}),
          song: {
            id: song.id,
            title: song.title,
            artist: song.artist,
            ...(arrangement && { arrangement }),
          },
        };

        setPageState({ status: "ready", song, plan, rawGpFile, progress });
      } catch {
        setPageState({ status: "error", message: "Failed to load practice session." });
      }
    };

    load();
  }, [songId, userId, arrangement]);

  const handleFinish = async () => {
    setIsFinishing(true);

    // Practising a song here moves it out of "want to learn" (or starts tracking
    // it) just like the free-practice timer does. PracticeSession has no songId,
    // so this session's time is not written to songProgress — only the status.
    if (pageState.status === "ready" && userId) {
      try {
        await ensureSongIsLearning(
          userId,
          pageState.song.id,
          pageState.song.title,
          pageState.song.artist,
          userAvatar || ""
        );
      } catch (error) {
        console.error("Failed to auto-update song status to learning", error);
      }
    }

    // `returnTo` sends the report's "Continue" button back to the songs page
    // once the time is logged, instead of leaving the user on the log form.
    const backTo = resolveSongsReturnPath(router.query.returnTo);
    router.push(`/report?returnTo=${encodeURIComponent(markStepPracticed(backTo, "song") ?? backTo)}`);
  };

  const handleClose = () => {
    // Return to wherever the user came from (favorites, songs board, …);
    // only fall back to the songs page when there's no history to go back to.
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/songs?view=management");
    }
  };

  if (pageState.status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#020202]">
        <Head>
          <title>Error | Riff Quest</title>
        </Head>
        <div className="flex flex-col items-center gap-4 text-zinc-500">
          <Music className="h-8 w-8 opacity-40" />
          <p className="text-sm font-bold">{pageState.message}</p>
          <BackLink label="Back to songs" onClick={handleClose} />
        </div>
      </div>
    );
  }

  if (pageState.status !== "ready") {
    return <PracticeLoadingScreen isReady={false} />;
  }

  return (
    <>
      <Head>
        <title>{pageState.plan.title} — Practice | Riff Quest</title>
      </Head>
      <PracticeSession
        plan={pageState.plan}
        rawGpFile={pageState.rawGpFile}
        onClose={handleClose}
        onFinish={handleFinish}
        isFinishing={isFinishing}
        autoReport={false}
        freeMode
      />
    </>
  );
}

SongPracticePage.getInitialProps = withAuthInitialProps();
