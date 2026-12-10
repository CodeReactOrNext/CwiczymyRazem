// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { submitDailyExerciseScore } from "feature/dailyExercise/services/dailyExercise.service";
import { findDailyDayKeyFor } from "feature/dailyExercise/utils/dailyExercise";
import { submitDuelRun } from "feature/duels/services/duels.service";
import { getExerciseUserRank } from "feature/leadboard/services/getExerciseUserRank";
import { recordSongAccuracy } from "feature/songs/services/userSongProgress.service";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { markExerciseCompleted, saveLeaderboardEntry, updateMicHighScore } from "../../../services/bpmProgressService";
import type { Exercise } from "../../../types/exercise.types";
import type { NoteMatchingHandle, NoteMatchingSnapshot } from "../contexts/NoteMatchingContext";
import { useScoreSaving } from "./useScoreSaving";

vi.mock("../../../services/bpmProgressService", () => ({
  markExerciseCompleted: vi.fn(),
  saveLeaderboardEntry: vi.fn(),
  updateClickHighScore: vi.fn(),
  updateEarTrainingHighScore: vi.fn(),
  updateMicHighScore: vi.fn(),
}));

vi.mock("feature/dailyExercise/services/dailyExercise.service", () => ({
  submitDailyExerciseScore: vi.fn(),
}));

vi.mock("feature/dailyExercise/utils/dailyExercise", () => ({
  findDailyDayKeyFor: vi.fn(),
}));

vi.mock("feature/duels/services/duels.service", () => ({
  submitDuelRun: vi.fn(),
}));

vi.mock("feature/leadboard/services/getExerciseUserRank", () => ({
  getExerciseUserRank: vi.fn(),
}));

vi.mock("feature/songs/services/userSongProgress.service", () => ({
  recordSongAccuracy: vi.fn(() => Promise.resolve()),
}));

// The selectors only have to be distinguishable; `useAppSelector` runs them.
vi.mock("feature/user/store/userSlice", () => ({
  selectUserAuth: () => "me",
  selectUserName: () => "Kasia",
  selectUserAvatar: () => "kasia.png",
}));

vi.mock("store/hooks", () => ({
  useAppSelector: (selector: (state: unknown) => unknown) => selector({}),
  useAppDispatch: () => vi.fn(),
}));

const exercise = {
  id: "ex1",
  title: "C Minor Pentatonic",
  category: "technique",
  metronomeSpeed: { min: 40, max: 200, recommended: 90 },
} as unknown as Exercise;

/** An exercise the player can't set a tempo on, so no tempo is worth reporting. */
const untimedExercise = { ...exercise, metronomeSpeed: undefined } as unknown as Exercise;

const handleFor = (score: number, minScoredBpm?: number | null, runMs?: number, playbackLeak?: boolean, played?: Partial<NoteMatchingSnapshot>) =>
  ({ current: { snapshot: () => ({ score, accuracy: 99, minScoredBpm, runMs, playbackLeak, ...played }) } }) as unknown as {
    current: NoteMatchingHandle | null;
  };

const saveRun = async ({
  score,
  previousBest,
  activeExercise = exercise,
  sessionBpm = 90,
  minScoredBpm,
  runMs,
  playbackLeak,
  duelId,
  songId,
  played,
}: {
  score: number;
  previousBest: number;
  activeExercise?: Exercise;
  sessionBpm?: number;
  minScoredBpm?: number | null;
  runMs?: number;
  playbackLeak?: boolean;
  duelId?: string;
  songId?: string;
  played?: Partial<NoteMatchingSnapshot>;
}) => {
  vi.mocked(updateMicHighScore).mockResolvedValue({
    isNewRecord: score > previousBest,
    previousScore: previousBest,
  });

  const { result } = renderHook(() =>
    useScoreSaving({
      activeExercise,
      currentExercise: activeExercise,
      isMicEnabled: true,
      earTrainingScore: 0,
      noteMatchingHandle: handleFor(score, minScoredBpm, runMs, playbackLeak, played),
      sessionBpm,
      duelId,
      songId,
    })
  );

  await act(async () => {
    await result.current.saveCurrentScores();
  });

  return result;
};

describe("useScoreSaving standings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
  });

  it("reports the tempo and the place the score landed in", async () => {
    const result = await saveRun({ score: 21_375, previousBest: 0 });

    expect(saveLeaderboardEntry).toHaveBeenCalledWith("me", "ex1", 21_375, "Kasia", "kasia.png", 90);
    expect(result.current.micStandingRef.current).toEqual({ bpm: 90, rank: 2 });
  });

  it("ranks the standing record, not a run that came in under it", async () => {
    await saveRun({ score: 21_375, previousBest: 40_000 });

    // The place belongs to the score that actually stands on the board.
    expect(getExerciseUserRank).toHaveBeenCalledWith("ex1", 40_000);
  });

  it("reports no tempo for an exercise that has none", async () => {
    const result = await saveRun({ score: 21_375, previousBest: 0, activeExercise: untimedExercise });

    expect(result.current.micStandingRef.current).toEqual({ rank: 2 });
  });

  it("reports no place when the leaderboard can't be read", async () => {
    vi.mocked(getExerciseUserRank).mockResolvedValue(null);

    const result = await saveRun({ score: 21_375, previousBest: 0 });

    expect(result.current.micStandingRef.current).toEqual({ bpm: 90 });
  });

  it("stamps a run whose tempo moved with the slowest tempo it scored at", async () => {
    const result = await saveRun({ score: 21_375, previousBest: 0, sessionBpm: 120, minScoredBpm: 60 });

    expect(saveLeaderboardEntry).toHaveBeenCalledWith("me", "ex1", 21_375, "Kasia", "kasia.png", 60);
    expect(result.current.micStandingRef.current).toEqual({ bpm: 60, rank: 2 });
  });

  it("leaves no standing behind when nothing was scored", async () => {
    const result = await saveRun({ score: 0, previousBest: 5_000 });

    expect(saveLeaderboardEntry).not.toHaveBeenCalled();
    expect(result.current.micStandingRef.current).toEqual({});
  });
});

describe("useScoreSaving completion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
  });

  it("marks the exercise done even when there was nothing to score", async () => {
    // A play-along / improv prompt: mic off, no hunt, no riddle — every scoring
    // branch stays shut, and the completion stamp is the only record of the run.
    const { result } = renderHook(() =>
      useScoreSaving({
        activeExercise: untimedExercise,
        currentExercise: untimedExercise,
        isMicEnabled: false,
        earTrainingScore: 0,
        noteMatchingHandle: handleFor(0),
        sessionBpm: 60,
      })
    );

    await act(async () => {
      await result.current.saveCurrentScores();
    });

    expect(updateMicHighScore).not.toHaveBeenCalled();
    expect(markExerciseCompleted).toHaveBeenCalledWith("me", "ex1", "C Minor Pentatonic", "technique");
  });

  it("still marks it done alongside a saved score", async () => {
    await saveRun({ score: 900, previousBest: 0 });
    expect(markExerciseCompleted).toHaveBeenCalledWith("me", "ex1", "C Minor Pentatonic", "technique");
  });
});

describe("useScoreSaving daily board", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
    vi.mocked(submitDailyExerciseScore).mockResolvedValue({ isNewBest: true });
  });

  it("puts a run of the exercise of the day on the daily board", async () => {
    vi.mocked(findDailyDayKeyFor).mockReturnValue("2026-09-30");

    await saveRun({ score: 21_375, previousBest: 40_000 });

    expect(submitDailyExerciseScore).toHaveBeenCalledWith({
      dayKey: "2026-09-30",
      exerciseId: "ex1",
      score: 21_375,
      accuracy: 99,
      bpm: 90,
    });
  });

  it("sends how the run was played along with its score", async () => {
    vi.mocked(findDailyDayKeyFor).mockReturnValue("2026-09-30");

    await saveRun({
      score: 21_375,
      previousBest: 0,
      played: {
        maxCombo: 2,
        onTimePct: 95,
        timing: { 1: 0, 2: 0, 3: 2 },
        noteLog: [
          { hit: true, timingMs: 12.4, cents: null, measure: 0 },
          { hit: false, timingMs: null, cents: null, measure: 1 },
        ],
      },
    });

    expect(submitDailyExerciseScore).toHaveBeenCalledWith(
      expect.objectContaining({
        run: { streak: 2, onTimePct: 95, timing: { 1: 0, 2: 0, 3: 2 }, notes: "0,12;1,x" },
      }),
    );
  });

  it("leaves the daily board alone for any other exercise", async () => {
    vi.mocked(findDailyDayKeyFor).mockReturnValue(null);

    await saveRun({ score: 21_375, previousBest: 0 });

    expect(submitDailyExerciseScore).not.toHaveBeenCalled();
  });
});

describe("useScoreSaving overtime runs", () => {
  /** A two-minute drill: one attempt may run 2:15 with the slack. */
  const twoMinuteExercise = { ...exercise, timeInMinutes: 2 } as unknown as Exercise;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
    vi.mocked(submitDailyExerciseScore).mockResolvedValue({ isNewBest: true });
    vi.mocked(findDailyDayKeyFor).mockReturnValue("2026-09-30");
  });

  it("ranks a run that fits the exercise's time", async () => {
    const result = await saveRun({ score: 21_375, previousBest: 0, activeExercise: twoMinuteExercise, runMs: 130_000 });

    expect(saveLeaderboardEntry).toHaveBeenCalled();
    expect(submitDailyExerciseScore).toHaveBeenCalled();
    expect(result.current.scoredRuns).toHaveLength(1);
  });

  it("keeps a run that outlasted the exercise off every board", async () => {
    const result = await saveRun({ score: 90_000, previousBest: 0, activeExercise: twoMinuteExercise, runMs: 10 * 60_000 });

    expect(saveLeaderboardEntry).not.toHaveBeenCalled();
    expect(getExerciseUserRank).not.toHaveBeenCalled();
    expect(submitDailyExerciseScore).not.toHaveBeenCalled();
    expect(result.current.scoredRuns).toEqual([]);
    // No place to report, but the tempo it was played at still stands.
    expect(result.current.micStandingRef.current).toEqual({ bpm: 90 });
  });

  it("still keeps an overtime run as the player's own record", async () => {
    await saveRun({ score: 90_000, previousBest: 0, activeExercise: twoMinuteExercise, runMs: 10 * 60_000 });

    expect(updateMicHighScore).toHaveBeenCalledWith("me", "ex1", 90_000, 99, "C Minor Pentatonic", "technique");
    expect(markExerciseCompleted).toHaveBeenCalled();
  });
});

describe("useScoreSaving runs the mic heard the playback in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
    vi.mocked(submitDailyExerciseScore).mockResolvedValue({ isNewBest: true });
    vi.mocked(submitDuelRun).mockResolvedValue(undefined as never);
    vi.mocked(findDailyDayKeyFor).mockReturnValue("2026-09-30");
  });

  it("keeps the run off every board", async () => {
    const result = await saveRun({ score: 90_000, previousBest: 0, playbackLeak: true });

    expect(saveLeaderboardEntry).not.toHaveBeenCalled();
    expect(submitDailyExerciseScore).not.toHaveBeenCalled();
    expect(result.current.scoredRuns).toEqual([]);
    expect(result.current.micStandingRef.current).toEqual({ bpm: 90 });
  });

  it("doesn't send it to a duel", async () => {
    await saveRun({ score: 90_000, previousBest: 0, playbackLeak: true, duelId: "duel1" });
    expect(submitDuelRun).not.toHaveBeenCalled();

    await saveRun({ score: 90_000, previousBest: 0, duelId: "duel1" });
    expect(submitDuelRun).toHaveBeenCalledWith({ duelId: "duel1", score: 90_000, accuracy: 99, bpm: 90 });
  });

  it("still keeps it as the player's own practice", async () => {
    await saveRun({ score: 90_000, previousBest: 0, playbackLeak: true });

    expect(updateMicHighScore).toHaveBeenCalledWith("me", "ex1", 90_000, 99, "C Minor Pentatonic", "technique");
    expect(markExerciseCompleted).toHaveBeenCalled();
  });
});

describe("useScoreSaving song accuracy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExerciseUserRank).mockResolvedValue(2);
  });

  it("keeps a scored run of a song's tab on the song", async () => {
    await saveRun({ score: 21_375, previousBest: 0, songId: "song1" });

    expect(recordSongAccuracy).toHaveBeenCalledWith("me", "song1", 99);
  });

  it("writes nothing to a song when the session isn't one", async () => {
    await saveRun({ score: 21_375, previousBest: 0 });

    expect(recordSongAccuracy).not.toHaveBeenCalled();
  });

  it("writes nothing when the run scored nothing", async () => {
    await saveRun({ score: 0, previousBest: 0, songId: "song1" });

    expect(recordSongAccuracy).not.toHaveBeenCalled();
  });
});
