import { QueryClientContext } from "@tanstack/react-query";
import { playAlongRunsKey, submitPlayAlongRun, usePlayAlongStore } from "feature/challenges/services/playAlong.service";
import { judgePlayAlongRun } from "feature/challenges/utils/playAlong";
import { submitDailyExerciseScore } from "feature/dailyExercise/services/dailyExercise.service";
import { findDailyDayKeyFor } from "feature/dailyExercise/utils/dailyExercise";
import { packDailyRun } from "feature/dailyExercise/utils/dailyRun";
import { duelScoreKind } from "feature/duels/data/duelPool";
import { submitDuelRun } from "feature/duels/services/duels.service";
import { recordPracticeRun } from "feature/exerciseGoals/services/exerciseGoals.service";
import { judgedRunNotice } from "feature/exerciseGoals/utils/judgedRunNotice";
import { submitRecordingTake } from "feature/guilds/services/guildRecording.service";
import { getExerciseUserRank } from "feature/leadboard/services/getExerciseUserRank";
import { recordSongAccuracy } from "feature/songs/services/userSongProgress.service";
import { selectUserAuth, selectUserAvatar, selectUserName } from "feature/user/store/userSlice";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import { useTranslation } from "hooks/useTranslation";
import type { RefObject } from "react";
import { useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";

import { getLeaderboardEntryScore, markExerciseCompleted, saveLeaderboardEntry, updateClickHighScore, updateEarTrainingHighScore, updateMicHighScore } from "../../../services/bpmProgressService";
import type { Exercise, ExercisePlan, ScoredRun } from "../../../types/exercise.types";
import { getExerciseTimeLimitMs, isRunFullLength, isRunWithinExerciseTime } from "../../../utils/exerciseTimeLimit";
import { hasLeaderboard } from "../../../utils/hasLeaderboard";
import { isClickAnsweredMode } from "../../../utils/huntModes";
import type { NoteMatchingHandle } from "../contexts/NoteMatchingContext";
import { earQuizRunScore, useEarQuizRunStore } from "../helpers/earQuizRunStore";

interface UseScoreSavingOptions {
  activeExercise:       Exercise;
  currentExercise:      Exercise;
  isMicEnabled:         boolean;
  earTrainingScore:     number;
  /**
   * The Play by Ear run as a leaderboard may take it: mic-heard melodies only,
   * solved within one attempt `limitMs` long (see earTrainingBoardScore). The
   * plain `earTrainingScore` also holds the "I had it" points and is the
   * player's own record only.
   */
  getEarTrainingBoardScore?: (limitMs: number | null) => number;
  noteMatchingHandle:   RefObject<NoteMatchingHandle | null>;
  /** Tempo the run is actually being played at — metronome BPM × speed multiplier. */
  sessionBpm:           number;
  /**
   * Save each scored run into its exercise's run history, where an open goal
   * may judge it. Off in goal mode, which saves its runs itself — as goal runs.
   */
  recordGoalChartRuns?: boolean;
  /** Length of the play-along video the exercise runs to, when it has one. */
  videoDurationSeconds?: number | null;
  /**
   * The duel this session plays, if any. Its scored runs are sent to the duel
   * and kept off every public board, which would otherwise show the opponent
   * who is playing what.
   */
  duelId?: string | null;
  /**
   * The part of the guild's recording session this session plays, if any. It
   * is generated for that session, so nothing of it is saved as the player's
   * own record: a take goes to the guild's tape, a rehearsal nowhere.
   */
  recording?: { partId: string; rehearsal: boolean } | null;
  /**
   * The challenge song this session is a play-along run of, if any. The run's
   * accuracy goes to the board's play-along ranking — whole runs only, never
   * to the exercise boards: the exercise is a one-off wrapper of the file.
   */
  challenge?: Pick<NonNullable<ExercisePlan["challenge"]>, "challengeId" | "songId" | "fingerprint" | "durationSec" | "bpm" | "isTrial"> | null;
  /**
   * The song this session plays the tab of, if any. Each scored run's accuracy
   * is then kept on the song's own progress too (its best is on the song list).
   */
  songId?: string | null;
  /**
   * True while the session is in learn mode — the tab waited for every note, so
   * nothing was played at tempo and the exercise is not done yet. Read at save
   * time, so a lesson never stamps the exercise as completed in the skill tree.
   */
  learnModeRef?: RefObject<boolean>;
}

/**
 * Where a saved run left the player, beyond the score itself — what the activity
 * feed reports alongside it.
 */
export interface RunStanding {
  /** Tempo this run was played at; absent on exercises without a metronome. */
  bpm?: number;
  /**
   * 1-based place the player holds on the exercise leaderboard. It ranks their
   * standing score, not this run: a run under their own record leaves that
   * record — and therefore the place — untouched. Absent when unreadable.
   */
  rank?: number;
}

export interface ScoreRecords {
  micHighScore?:         { exerciseTitle: string; score: number; accuracy: number; previousScore: number };
  earTrainingHighScore?: { exerciseTitle: string; score: number; previousScore: number };
  clickHighScore?:       { exerciseTitle: string; score: number; accuracy: number; previousScore: number };
}

export function useScoreSaving({
  activeExercise, currentExercise, isMicEnabled,
  earTrainingScore, getEarTrainingBoardScore, noteMatchingHandle, sessionBpm, recordGoalChartRuns = true,
  videoDurationSeconds = null, duelId = null, recording = null, challenge = null, songId = null, learnModeRef,
}: UseScoreSavingOptions) {
  const dispatch = useAppDispatch();
  // Read straight off the context: the hook also runs without a provider (tests, previews).
  const queryClient = useContext(QueryClientContext);
  const userAuth   = useAppSelector(selectUserAuth);
  const userName   = useAppSelector(selectUserName);
  const userAvatar = useAppSelector(selectUserAvatar);
  const { t: tGoals } = useTranslation("goals");
  const exerciseRecordsRef = useRef<ScoreRecords>({});
  // Read through a ref: `saveCurrentScores` is reached from callbacks that
  // deliberately freeze their deps (the exam auto-finish, the dev shortcut), and
  // a frozen closure must still stamp the tempo the session is on right now.
  const sessionBpmRef = useRef(sessionBpm);
  useEffect(() => { sessionBpmRef.current = sessionBpm; }, [sessionBpm]);
  // Filled by the last `saveCurrentScores()`, which every finish path awaits
  // before submitting — so the report can carry the standing into the feed.
  const micStandingRef = useRef<RunStanding>({});
  const earTrainingStandingRef = useRef<RunStanding>({});
  // Every scored run of the session, so the summary can place each exercise on
  // its own leaderboard — not just the last one played. State, not a ref: the
  // summary reads this while rendering.
  const [scoredRuns, setScoredRuns] = useState<ScoredRun[]>([]);

  const recordScoredRun = (run: ScoredRun, isRanked: boolean) => {
    // The summary card places each run on its board — skip runs that stay off it.
    if (!isRanked) return;
    setScoredRuns((tracked) => {
      // Keyed by exercise, not by score type: one exercise has one leaderboard,
      // and a click hunt with the mic on saves under both types, same score.
      const known = tracked.find((entry) => entry.exerciseId === run.exerciseId);
      if (!known) return [...tracked, run];
      // Replaying an exercise keeps the better run, but the record it started
      // from: by the second save the "previous best" already includes the first.
      // The tempo travels with the score it was set at, never with the other one.
      return tracked.map((entry) =>
        entry === known && run.score > entry.score
          ? { ...entry, score: run.score, bpm: run.bpm }
          : entry
      );
    });
  };

  const saveCurrentScores = async () => {
    const snap       = noteMatchingHandle.current?.snapshot();
    const exId       = activeExercise.id;
    const exTitle    = activeExercise.title;
    const exCategory = activeExercise.category;
    // Only exercises that carry a tempo get one on the board. Everything else
    // sits at the metronome's fallback 60 BPM, which would read as a real —
    // and identical — result for every player. A run whose tempo moved is
    // stamped with the slowest tempo it scored at, not the one it ended on.
    const runBpm     = activeExercise.metronomeSpeed
      ? Math.round(snap?.minScoredBpm ?? sessionBpmRef.current)
      : undefined;
    // A branch that doesn't fire this time must not report the previous
    // exercise's standing as if it belonged to this one.
    micStandingRef.current = {};
    earTrainingStandingRef.current = {};
    // A run that kept scoring past the exercise's own time is no attempt at the
    // exercise, so it stays off every board. It still counts as the player's own
    // practice: their record, goal chart and completion take it like any other.
    const isWithinTime = isRunWithinExerciseTime(activeExercise, snap?.runMs ?? 0, videoDurationSeconds);
    // A run the mic heard the tab's own guitar through speakers for may have
    // scored the playback rather than the player. It is kept off the boards the
    // same way, and counts as practice the same way.
    const isPlaybackAssisted = !!snap?.playbackLeak;
    if (recording) {
      // Only a whole take counts: one cut short is a false start, not a take.
      const isWholeTake = snap?.runMs === undefined || isRunFullLength(activeExercise, snap.runMs, videoDurationSeconds);
      const isScoredTake = !!userAuth && isMicEnabled && !!snap && snap.score > 0 && !learnModeRef?.current;
      if (!recording.rehearsal && isScoredTake && isWholeTake && !isPlaybackAssisted) {
        // Awaited, so the guild page has the verdict by the time the player is back on it.
        await submitRecordingTake({ partId: recording.partId, accuracy: snap.accuracy, bpm: runBpm ?? sessionBpmRef.current, notes: snap.noteTimeline.length })
          .catch((error) => console.error("Recording take was not saved", error));
      }
      return;
    }
    if (challenge) {
      // Judged by the same rules the server holds it to (feature/challenges/utils/playAlong),
      // so a run that can't count says why instead of failing on the way in.
      const { setOutcome } = usePlayAlongStore.getState();
      const isScoredRun = !!userAuth && isMicEnabled && !!snap && snap.score > 0 && !learnModeRef?.current;
      if (!isScoredRun) return;
      if (isPlaybackAssisted) {
        setOutcome({ kind: "not_counted", songId: challenge.songId, reason: "playback" });
        return;
      }
      const run = {
        challengeId: challenge.challengeId,
        songId: challenge.songId,
        accuracy: snap.accuracy,
        runMs: snap.runMs ?? 0,
        fingerprint: challenge.fingerprint,
        bpm: snap.minScoredBpm ?? sessionBpmRef.current,
      };
      const rejection = judgePlayAlongRun(run, challenge);
      if (rejection) {
        setOutcome({ kind: "not_counted", songId: challenge.songId, reason: rejection });
        return;
      }
      if (challenge.isTrial) {
        setOutcome({ kind: "not_counted", songId: challenge.songId, reason: "trial" });
        return;
      }
      // Awaited, so the board shows the new standing when the player is back on it.
      await submitPlayAlongRun(run)
        .then((result) => {
          setOutcome({ kind: "saved", songId: challenge.songId, accuracy: result.run.lastAccuracy, isNewBest: result.isNewBest });
          void queryClient?.invalidateQueries({ queryKey: playAlongRunsKey(challenge.challengeId) });
        })
        .catch((error) => {
          console.error("Play-along run was not saved", error);
          const reason = (error as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "error";
          setOutcome({ kind: "not_counted", songId: challenge.songId, reason });
        });
      return;
    }
    const isRanked = !duelId && hasLeaderboard(activeExercise) && isWithinTime && !isPlaybackAssisted;
    // A duel judges the same way the boards do: a run past the exercise time, or
    // one the speakers played along to, is no attempt at it. Awaited, so the duel
    // page shows the run on the way back; a failure is logged and never holds up the finish.
    const sendDuelRun = async (score: number, accuracy: number) => {
      if (!duelId || !isWithinTime || isPlaybackAssisted) return;
      await submitDuelRun({ duelId, score, accuracy, ...(runBpm ? { bpm: runBpm } : {}) })
        .catch((error) => console.error("Duel run was not saved", error));
    };

    /**
     * Puts a score on the board and reads back the place it lands in. The write
     * isn't awaited: the count only looks at players *above* the standing score,
     * and the player's own entry is never one of them.
     */
    const placeOnLeaderboard = async (uid: string, score: number, previousBest: number): Promise<RunStanding> => {
      // An overtime run still reports the tempo it was played at, just no place.
      if (!isRanked) return hasLeaderboard(activeExercise) && runBpm ? { bpm: runBpm } : {};
      // Once the score is on the board, the trophy key, the preview and the
      // board itself read it again instead of showing the place from before.
      void Promise.resolve(saveLeaderboardEntry(uid, exId, score, userName || "Anonymous", userAvatar || "", runBpm))
        .then(() => {
          for (const key of ["exerciseStanding", "exerciseLeaderboard", "exerciseLeaderboardCount", "exerciseLeaderboardTop"]) {
            void queryClient?.invalidateQueries({ queryKey: [key, exId] });
          }
        });
      const rank = await getExerciseUserRank(exId, Math.max(score, previousBest));
      return { ...(runBpm ? { bpm: runBpm } : {}), ...(rank ? { rank } : {}) };
    };

    if (userAuth && isMicEnabled && snap && snap.score > 0) {
      const result = await updateMicHighScore(userAuth, exId, snap.score, snap.accuracy, exTitle, exCategory);
      recordScoredRun({ exerciseId: exId, exerciseTitle: exTitle, score: snap.score, scoreType: "mic", previousBest: result.previousScore, bpm: runBpm }, isRanked);
      micStandingRef.current = await placeOnLeaderboard(userAuth, snap.score, result.previousScore);
      if (duelScoreKind(activeExercise) === "mic") await sendDuelRun(snap.score, snap.accuracy);
      // The exercise of the day keeps its own board on top of the all-time one.
      // Not awaited — a failed daily write must never hold up the report.
      const dailyDayKey = findDailyDayKeyFor(exId);
      if (dailyDayKey && isRanked) {
        const run = packDailyRun(snap);
        submitDailyExerciseScore({ dayKey: dailyDayKey, exerciseId: exId, score: snap.score, accuracy: snap.accuracy, bpm: runBpm, ...(run && { run }) })
          .catch((error) => console.error("Daily exercise score was not saved", error));
      }
      // Every scored run goes into the exercise's run history, and an open goal
      // judges the ones that were a real attempt at its milestone. Not awaited,
      // and the service swallows its own errors — never worth a stalled finish.
      if (recordGoalChartRuns && runBpm && !learnModeRef?.current) {
        const isFullLength = isRunFullLength(activeExercise, snap.runMs ?? 0, videoDurationSeconds);
        void recordPracticeRun(userAuth, activeExercise, { bpm: runBpm, accuracy: Math.round(snap.accuracy) }, snap.timingPrecision ?? null, isFullLength)
          .then((judged) => {
            // A run an open goal judged is a goal run, wherever it was played.
            if (judged) {
              dispatch(updateQuestProgress({ type: "goal_run" }));
              if (judged.outcome.stageCleared) dispatch(updateQuestProgress({ type: "tempo_cleared" }));
            }
            const notice = judged && judgedRunNotice(judged, Math.round(snap.accuracy), tGoals);
            if (!notice) return;
            const show = notice.tone === "success" ? toast.success : toast;
            show(notice.title, { description: notice.description });
          });
      }
      // A song's tab: the run's accuracy also goes on the song itself, which is
      // what the song list shows. Not awaited, like the run history above.
      if (songId && !learnModeRef?.current) {
        void recordSongAccuracy(userAuth, songId, snap.accuracy)
          .catch((error) => console.error("Song accuracy was not saved", error));
      }
      if (result.isNewRecord) {
        exerciseRecordsRef.current = {
          ...exerciseRecordsRef.current,
          micHighScore: { exerciseTitle: exTitle, score: snap.score, accuracy: snap.accuracy, previousScore: result.previousScore },
        };
      }
    }

    if (userAuth && currentExercise.riddleConfig?.mode === "sequenceRepeat" && earTrainingScore > 0) {
      // The player's own record takes every point, "I had it" ones included.
      const result = await updateEarTrainingHighScore(userAuth, exId, earTrainingScore, exTitle, exCategory);
      // Boards and duels take only what the mic heard within one attempt — a
      // self-marked point, or one from the tenth minute of a 3-minute drill,
      // says nothing anyone else can be ranked against.
      const boardScore = getEarTrainingBoardScore?.(getExerciseTimeLimitMs(activeExercise)) ?? 0;
      if (boardScore > 0) {
        // The board's own best, not the record above: the two count different points.
        const boardBest = isRanked ? await getLeaderboardEntryScore(userAuth, exId) : 0;
        recordScoredRun({ exerciseId: exId, exerciseTitle: exTitle, score: boardScore, scoreType: "earTraining", previousBest: boardBest, bpm: runBpm }, isRanked);
        earTrainingStandingRef.current = await placeOnLeaderboard(userAuth, boardScore, boardBest);
        // Play by Ear has no accuracy of its own — 0 tells the duel page not to show one.
        if (duelScoreKind(activeExercise) === "earTraining") await sendDuelRun(boardScore, 0);
      }
      if (result.isNewRecord) {
        exerciseRecordsRef.current = {
          ...exerciseRecordsRef.current,
          earTrainingHighScore: { exerciseTitle: exTitle, score: earTrainingScore, previousScore: result.previousScore },
        };
      }
    }

    if (userAuth && isClickAnsweredMode(currentExercise.noteHuntConfig?.mode) && snap && snap.score > 0) {
      const result = await updateClickHighScore(userAuth, exId, snap.score, snap.accuracy, exTitle, exCategory);
      recordScoredRun({ exerciseId: exId, exerciseTitle: exTitle, score: snap.score, scoreType: "click", previousBest: result.previousScore, bpm: runBpm }, isRanked);
      micStandingRef.current = await placeOnLeaderboard(userAuth, snap.score, result.previousScore);
      if (duelScoreKind(activeExercise) === "click") await sendDuelRun(snap.score, snap.accuracy);
      if (result.isNewRecord) {
        exerciseRecordsRef.current = {
          ...exerciseRecordsRef.current,
          clickHighScore: { exerciseTitle: exTitle, score: snap.score, accuracy: snap.accuracy, previousScore: result.previousScore },
        };
      }
    }

    // The listening quizzes keep no score of their own anywhere but here: a duel
    // reads the run's answers (only those given with the clock running).
    if (userAuth && duelId && duelScoreKind(activeExercise) === "quiz") {
      const { correct, answered } = useEarQuizRunStore.getState();
      if (answered > 0) {
        await sendDuelRun(earQuizRunScore(correct, answered), Math.round((correct / answered) * 100));
      }
    }

    // Last, so it merges on top of whatever the branches above wrote: the exercise
    // was played through, and that alone is what marks it done in the skill tree.
    // Every branch above is conditional on a score, and a good part of the
    // catalogue — improv prompts, play-alongs, ear quizzes, the mic-less drills —
    // has no score to earn, so without this nothing would ever be recorded for them.
    if (userAuth && !learnModeRef?.current) await markExerciseCompleted(userAuth, exId, exTitle, exCategory);
  };

  return { saveCurrentScores, exerciseRecordsRef, scoredRuns, micStandingRef, earTrainingStandingRef };
}
