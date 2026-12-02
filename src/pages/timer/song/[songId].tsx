import { useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "assets/components/ui/skeleton";
import { useActivityLog } from "components/ActivityLog/hooks/useActivityLog";
import { playedChallengeSong } from "feature/challenges/services/currentChallengeQuery";
import { LiveMotivationToasts } from "feature/liveMotivate/components/LiveMotivationToasts";
import { TimeSplitterModal } from "feature/practice/components/TimeSplitterModal";
import { ensureSongIsLearning,updateSongStatus } from "feature/songs/services/udateSongStatus";
import type { Song, SongArrangement } from "feature/songs/types/songs.type";
import { parseArrangement } from "feature/songs/utils/arrangements.utils";
import { resolveSongsReturnPath } from "feature/songs/utils/songsReturnPath";
import { selectCurrentUserStats, selectPreviousUserStats, selectRaitingData,selectUserAuth, selectUserAvatar } from "feature/user/store/userSlice";
import { setActivity } from "feature/user/store/userSlice";
import { updateUserStats } from "feature/user/store/userSlice.asyncThunk";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import type { ReportFormikInterface } from "feature/user/view/ReportView/ReportView.types";
import { doc, getDoc } from "firebase/firestore";
import useTimer from "hooks/useTimer";
import AppLayout from "layouts/AppLayout";
import RatingPopUpLayout from "layouts/RatingPopUpLayout";
import { SongTimerLayout } from "layouts/TimerLayout/SongTimerLayout";
import { useRouter } from "next/router";
import type { ReactElement } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";
import { convertMsToHMS } from "utils/converter";
import { db } from "utils/firebase/client/firebase.utils";

/** Mirrors SongTimerLayout: the title row, the timer bar, then the song's content. */
const SongTimerSkeleton = () => (
    <div className='h-full space-y-5 px-4 pb-8 md:p-8' aria-busy='true'>
        <div className='pl-14 sm:pl-0'>
            <Skeleton className='h-9 w-48' />
        </div>
        <div className='mx-auto w-full space-y-8 px-2'>
            <Skeleton variant='block' className='h-16 sm:h-[68px]' />
            <Skeleton variant='block' className='h-[420px]' />
        </div>
    </div>
);

const SongPracticeTimer: NextPageWithLayout = () => {
    const router = useRouter();
    const { songId, returnTo } = router.query;
    // Picked in the practice-mode modal; can still be changed when saving.
    const [arrangement, setArrangement] = useState<SongArrangement | null>(
        () => parseArrangement(router.query.arrangement) ?? null
    );
    // Songs are practised in a run — finishing one should leave the user on the
    // songs page, ready to pick the next one, not on the dashboard.
    const songsReturnPath = resolveSongsReturnPath(returnTo);

    const timer = useTimer();
    const dispatch = useAppDispatch();
    const userId = useAppSelector(selectUserAuth);
    const userAvatar = useAppSelector(selectUserAvatar);
    const currentUserStats = useAppSelector(selectCurrentUserStats);
    const previousUserStats = useAppSelector(selectPreviousUserStats);
    const raitingData = useAppSelector(selectRaitingData);
    const { reportList } = useActivityLog(userId as string);
    const queryClient = useQueryClient();
    
    const [song, setSong] = useState<Song | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSplitterOpen, setIsSplitterOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    // Lets the summary skip the "I've learned this song" checkbox for songs
    // that are already on the learned list.
    const [isAlreadyLearned, setIsAlreadyLearned] = useState(false);

    useEffect(() => {
        if (!userId || !songId || typeof songId !== "string") return;
        getDoc(doc(db, "users", userId, "userSongs", songId))
            .then((snap) => setIsAlreadyLearned(snap.exists() && snap.data().status === "learned"))
            .catch((error) => console.error("Error fetching song status:", error));
    }, [userId, songId]);

    useEffect(() => {
        const fetchSong = async () => {
            if (!songId || typeof songId !== 'string') return;
            try {
                const docRef = doc(db, "songs", songId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setSong({ id: docSnap.id, ...docSnap.data() } as Song);
                } else {
                    toast.error("Song not found");
                    router.push("/songs?view=board");
                }
            } catch (error) {
                console.error("Error fetching song:", error);
                toast.error("Failed to load song");
            } finally {
                setIsLoading(false);
            }
        };

        fetchSong();
    }, [songId, router]);

    const timerSubmitHandler = () => {
        timer.stopTimer();
        if (timer.getTime() < 1000) {
            toast.warning("Practice more than 1 second to save!");
            return;
        }
        setIsSplitterOpen(true);
    };

    const handleConfirmSplit = async (hearingTime: number, techniqueTime: number, markAsLearned: boolean) => {
        if (!song || isSubmitting) {
            return;
        }

        setIsSubmitting(true);

        // Calculate minutes independently of Redux, ensuring precision
        const totalMinutes = Math.round((techniqueTime + hearingTime) / 60000);
        const finalTotalMinutes = totalMinutes === 0 && (techniqueTime + hearingTime) > 30000 ? 1 : totalMinutes;
        
        const tMins = Math.round(finalTotalMinutes * (techniqueTime / (techniqueTime + hearingTime || 1)));
        const hMins = finalTotalMinutes - tMins;

        const inputData: ReportFormikInterface = {
            techniqueHours: "0",
            techniqueMinutes: tMins.toString(),
            theoryHours: "0",
            theoryMinutes: "0",
            hearingHours: "0",
            hearingMinutes: hMins.toString(),
            creativityHours: "0",
            creativityMinutes: "0",
            habbits: [],
            countBackDays: 0,
            reportTitle: `Song: ${song.artist} - ${song.title}`,
            avatarUrl: userAvatar ?? null,
            songId: song.id,
            songTitle: song.title,
            songArtist: song.artist,
        };

        try {
            dispatch(updateQuestProgress({ type: 'practice_any_song' }));
            void playedChallengeSong(queryClient, [song.id]).then((played) => {
                if (played) dispatch(updateQuestProgress({ type: 'challenge_play' }));
            });

            const totalMins = Math.floor(tMins + hMins);
            if (totalMins > 0) {
               dispatch(updateQuestProgress({ type: 'practice_total_time', amount: totalMins }));
               dispatch(updateQuestProgress({ type: 'long_session', amount: totalMins }));
            }
            if (tMins > 0) {
               dispatch(updateQuestProgress({ type: 'practice_technique_time', amount: tMins }));
            }
            if (hMins > 0) {
               dispatch(updateQuestProgress({ type: 'practice_hearing_time', amount: hMins }));
            }

            // A song session counts technique + hearing as practice categories,
            // so it should feed the combo quests just like a plan session does.
            if (tMins > 0 || hMins > 0) {
               const categoryMinutes = { technique: tMins, hearing: hMins };
               dispatch(updateQuestProgress({ type: 'well_rounded', categoryMinutes }));
               dispatch(updateQuestProgress({ type: 'two_categories_min', categoryMinutes }));
            }

            // Record session for the specific song progress first, so the time
            // from this session counts towards the practice-time threshold that
            // gates the "learned" points awarded below.
            if (userId) {
                const { recordPracticeSession } = await import("feature/songs/services/userSongProgress.service");
                await recordPracticeSession(
                    userId,
                    song.id,
                    techniqueTime + hearingTime,
                    null,
                    null,
                    arrangement ?? undefined
                );
            }

            if (markAsLearned && !isAlreadyLearned && userId) {
                try {
                    await updateSongStatus(
                        userId,
                        song.id,
                        song.title,
                        song.artist,
                        "learned",
                        userAvatar || ""
                    );
                    setIsAlreadyLearned(true);
                    toast.success("Song marked as learned!");
                } catch (error) {
                    console.error("Failed to update song status", error);
                    toast.error("Failed to mark as learned");
                }
            } else if (userId) {
                // Practicing a song that's still "want to learn" (or not tracked at
                // all) automatically moves it into "learning".
                try {
                    await ensureSongIsLearning(userId, song.id, song.title, song.artist, userAvatar || "");
                } catch (error) {
                    console.error("Failed to auto-update song status to learning", error);
                }
            }

            // The song board caches the lists for 10 minutes — without this the
            // song would still show in its old column after the session.
            if (userId) {
                queryClient.invalidateQueries({ queryKey: ["user-songs", userId] });
            }

            await dispatch(updateUserStats({ inputData })).unwrap();
            setIsSplitterOpen(false);
            setShowSuccess(true);
        } catch (error) {
            console.error("Failed to submit report:", error);
            toast.error("Failed to save practice session");
            setIsSplitterOpen(false);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleBack = () => {
        // Return to wherever the user came from (favorites, songs board, …);
        // only fall back to the songs board when there's no history to go back to.
        const leave = () => {
            if (typeof window !== "undefined" && window.history.length > 1) {
                router.back();
            } else {
                router.push(songsReturnPath);
            }
        };
        if (timer.getTime() > 0) {
            if (confirm("Abandon this session?")) leave();
        } else {
            leave();
        }
    };

    // Update online activity
    useEffect(() => {
        if (userId && song) {
            dispatch(setActivity({
                planTitle: "Practicing Song",
                exerciseTitle: `${song.artist} - ${song.title}`,
                category: "technique", // Songs are mostly technique
                timestamp: Date.now(),
                songId: song.id,
            }));
        }

        return () => {
            dispatch(setActivity(null));
        };
    }, [userId, song, dispatch]);

    useEffect(() => {
        if (!song) {
            document.title = "Practice Song - Riff Quest";
            return () => { document.title = "Riff Quest"; };
        }
        
        if (timer.timerEnabled) {
            document.title = `${convertMsToHMS(timer.getTime())} - ${song.title}`;
            const unsubscribe = timer.subscribe((time) => {
                document.title = `${convertMsToHMS(time)} - ${song.title}`;
            });
            return () => {
                unsubscribe();
                document.title = "Riff Quest";
            };
        } else {
            document.title = "Practice Song - Riff Quest";
        }
        return () => { document.title = "Riff Quest"; };
    }, [timer.timerEnabled, song, timer]);

    if (isLoading || !song) {
        return <SongTimerSkeleton />;
    }

    if (showSuccess && raitingData && currentUserStats && previousUserStats) {
        return (
            <RatingPopUpLayout
                onClick={() => router.push(songsReturnPath)}
                ratingData={raitingData}
                currentUserStats={currentUserStats}
                previousUserStats={previousUserStats}
                activityData={reportList as any}
            />
        );
    }

    return (
        <>
            <SongTimerLayout
                timer={timer}
                song={song}
                timerSubmitHandler={timerSubmitHandler}
                onBack={handleBack}
                userId={userId as string}
                songId={song.id}
            />

            <LiveMotivationToasts compact={false} turned={false} hold={false} />

            <TimeSplitterModal 
                isOpen={isSplitterOpen}
                totalTime={timer.getTime()}
                songTitle={song.title}
                onConfirm={handleConfirmSplit}
                onCancel={() => setIsSplitterOpen(false)}
                isLoading={isSubmitting}
                isAlreadyLearned={isAlreadyLearned}
                arrangement={arrangement}
                onArrangementChange={setArrangement}
            />
        </>
    );
};

SongPracticeTimer.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId="exercise" subtitle="Practice Song" variant="secondary">
      {page}
    </AppLayout>
  );
};

export default SongPracticeTimer;

SongPracticeTimer.getInitialProps = withAuthInitialProps();
