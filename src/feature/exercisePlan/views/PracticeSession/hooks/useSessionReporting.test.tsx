// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { Challenge } from "feature/challenges/types/challenge.types";
import { currentChallengeId } from "feature/challenges/utils/challengeMonth";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateQuestProgress = vi.fn((payload: { type: string }) => payload);

vi.mock("components/ActivityLog/hooks/useActivityLog", () => ({
  useActivityLog: () => ({ reportList: [] }),
}));
vi.mock("feature/challenges/services/challenges.service", () => ({
  getChallenge: vi.fn(),
  ensureCurrentChallenge: vi.fn(),
  invalidateChallengeCaches: vi.fn(),
}));
vi.mock("feature/user/store/userSlice", () => ({
  selectCurrentUserStats: () => null,
  selectUserAuth: () => "player",
}));
vi.mock("feature/user/store/userSlice.asyncThunk", () => ({
  updateUserStats: () => ({ unwrap: async () => ({ raitingData: {} }) }),
}));
vi.mock("feature/user/store/userSlice.questActions", () => ({
  updateQuestProgress: (payload: { type: string }) => updateQuestProgress(payload),
}));
vi.mock("posthog-js", () => ({ default: { capture: vi.fn() } }));
vi.mock("store/hooks", () => ({
  useAppDispatch: () => (action: unknown) => action,
  useAppSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

const { useSessionReporting } = await import("./useSessionReporting");

const playAlongPlan = (songId: string) =>
  ({
    id: `challenge-${currentChallengeId()}-${songId}`,
    title: "Play along",
    exercises: [{ id: `challenge-${songId}`, title: "Song", relatedSkills: [] }],
    challenge: { challengeId: currentChallengeId(), songId },
  }) as unknown as ExercisePlan;

const finish = async (plan: ExercisePlan) => {
  const client = new QueryClient();
  client.setQueryData(["challenge", currentChallengeId()], {
    id: currentChallengeId(),
    songs: [{ songId: "s1" }],
  } as unknown as Challenge);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => useSessionReporting({ plan, avatar: null, completedExercises: [0] }),
    { wrapper },
  );
  await act(() =>
    result.current.handleFinishSession(
      { technique: 180_000, theory: 0, hearing: 0, creativity: 0 },
      vi.fn(),
    ),
  );
};

describe("useSessionReporting — the Challenge song quest", () => {
  beforeEach(() => updateQuestProgress.mockClear());

  it("counts a play-along run of a board song", async () => {
    await finish(playAlongPlan("s1"));
    await waitFor(() => expect(updateQuestProgress).toHaveBeenCalledWith({ type: "challenge_play" }));
  });

  it("leaves it alone for a song that is not on the board", async () => {
    await finish(playAlongPlan("s9"));
    expect(updateQuestProgress).toHaveBeenCalledWith({ type: "practice_total_time", amount: 3 });
    expect(updateQuestProgress).not.toHaveBeenCalledWith({ type: "challenge_play" });
  });
});
