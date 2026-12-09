// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ChatAttachmentPicker } from "feature/chat/components/ChatAttachmentPicker";
import { getUserExercisePlans } from "feature/exercisePlan/services/getUserExercisePlans";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { fetchFeedbackBoard } from "feature/feedbackBoard/services/feedbackBoard.service";
import type {
  FeedbackStatus,
  FeedbackThreadSummary,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("feature/feedbackBoard/services/feedbackBoard.service", () => ({
  fetchFeedbackBoard: vi.fn(),
}));
vi.mock("feature/exercisePlan/services/getUserExercisePlans", () => ({
  getUserExercisePlans: vi.fn(),
}));
vi.mock("feature/songs/services/getUserSongs", () => ({
  getUserSongs: vi.fn(),
}));
vi.mock("feature/recordings/services/getRecordings", () => ({
  getRecordings: vi.fn(),
}));
vi.mock("feature/arsenal/hooks/useUserArsenal", () => ({
  useUserArsenal: () => ({ data: undefined, isLoading: false }),
}));

const thread = (
  number: number,
  title: string,
  status: FeedbackStatus,
): FeedbackThreadSummary => ({
  number,
  title,
  kind: "feedback",
  status,
  closeReason: null,
  author: { uid: "u1", name: "Kostek", avatar: null, isOwner: false },
  createdAt: "2026-12-08T10:00:00Z",
  updatedAt: "2026-12-08T10:00:00Z",
  commentCount: 0,
  voteCount: 0,
  discordLikeCount: 0,
  hasMyVote: false,
});

const renderPicker = (onPick = vi.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAttachmentPicker
        open
        onOpenChange={() => {}}
        userId='me'
        onPick={onPick}
      />
    </QueryClientProvider>,
  );
  return onPick;
};

describe("ChatAttachmentPicker — feedback threads", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists open threads only and shares the picked one as a card", async () => {
    vi.mocked(fetchFeedbackBoard).mockResolvedValue({
      threads: [thread(93, "Attach feedback in chat", "open")],
      counts: { open: 1, closed: 4 },
    });
    const onPick = renderPicker();

    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));

    const row = await screen.findByText("Attach feedback in chat");
    expect(fetchFeedbackBoard).toHaveBeenCalledWith("open");
    expect(fetchFeedbackBoard).not.toHaveBeenCalledWith("closed");

    fireEvent.click(row);
    expect(onPick).toHaveBeenCalledWith({
      kind: "feedback",
      number: 93,
      title: "Attach feedback in chat",
      label: "feedback",
      status: "open",
    });
  });

  it("finds a thread by its number", async () => {
    vi.mocked(fetchFeedbackBoard).mockImplementation(async (status) => ({
      threads:
        status === "open"
          ? [
              thread(93, "Attach feedback in chat", "open"),
              thread(7, "Dark mode for tabs", "open"),
            ]
          : [],
      counts: { open: 2, closed: 0 },
    }));
    renderPicker();

    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    await screen.findByText("Dark mode for tabs");

    fireEvent.change(screen.getByLabelText("Search…"), {
      target: { value: "#93" },
    });

    await waitFor(() =>
      expect(screen.queryByText("Dark mode for tabs")).toBeNull(),
    );
    expect(screen.getByText("Attach feedback in chat")).toBeTruthy();
  });
});

describe("ChatAttachmentPicker — my plans", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const plan = (id: string, title: string, isPublic: boolean) =>
    ({
      id,
      title,
      description: "",
      difficulty: "medium",
      category: "mixed",
      exercises: [{ timeInMinutes: 10 }, { timeInMinutes: 5 }],
      isPublic,
      userId: "me",
    }) as unknown as ExercisePlan;

  it("offers only the player's public plans", async () => {
    vi.mocked(getUserExercisePlans).mockResolvedValue([
      plan("p1", "Morning chops", true),
      plan("p2", "Secret drills", false),
    ]);
    const onPick = renderPicker();

    fireEvent.click(screen.getByRole("button", { name: "My plans" }));

    const row = await screen.findByText("Morning chops");
    expect(screen.queryByText("Secret drills")).toBeNull();
    expect(getUserExercisePlans).toHaveBeenCalledWith("me");

    fireEvent.click(row);
    expect(onPick).toHaveBeenCalledWith({
      kind: "plan",
      id: "p1",
      title: "Morning chops",
      subtitle: "medium · 15 min",
    });
  });

  it("says why the list is empty when no plan is public", async () => {
    vi.mocked(getUserExercisePlans).mockResolvedValue([
      plan("p2", "Secret drills", false),
    ]);
    renderPicker();

    fireEvent.click(screen.getByRole("button", { name: "My plans" }));

    expect(
      await screen.findByText(
        "Only public plans can be shared. Make one public in My plans.",
      ),
    ).toBeTruthy();
  });
});
