// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type {
  Challenge,
  ChallengePlayAlongRun,
  ChallengeSubmission,
} from "feature/challenges/types/challenge.types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isLive: true,
  runs: [] as unknown[],
  store: { outcome: null, setOutcome: () => undefined },
}));

vi.mock("hooks/useTranslation", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join("|")}` : key;
  return { useTranslation: () => ({ t }) };
});
vi.mock("feature/challenges/utils/challengeMonth", () => ({
  isChallengeLive: () => mocks.isLive,
}));
vi.mock("feature/challenges/services/playAlong.service", () => ({
  usePlayAlongRuns: () => ({ data: mocks.runs, isLoading: false }),
  usePlayAlongStore: (select: (state: typeof mocks.store) => unknown) => select(mocks.store),
}));
vi.mock("feature/songs/components/SongRow/SongRow", () => ({ SongThumb: () => null }));
vi.mock("feature/challenges/components/PlayAlongAdminControls", () => ({
  PlayAlongAdminControls: ({ song }: { song: { songId: string } }) => (
    <span data-testid={`admin-${song.songId}`} />
  ),
}));
vi.mock("feature/challenges/components/PlayAlongDialog", () => ({
  PlayAlongDialog: ({ song }: { song: { title: string } | null }) =>
    song ? <div data-testid='play-along-dialog'>{song.title}</div> : null,
}));
vi.mock("feature/challenges/components/PlayAlongRankingDialog", () => ({
  PlayAlongRankingDialog: () => null,
}));
vi.mock("feature/challenges/components/SongPreviewDialog", () => ({ SongPreviewDialog: () => null }));
vi.mock("feature/challenges/components/SubmitRecordingDialog", () => ({
  SubmitRecordingDialog: () => null,
}));
vi.mock("feature/recordings/components/RecordingViewModal", () => ({
  RecordingViewModal: ({ recordingId }: { recordingId: string | null }) =>
    recordingId ? <div data-testid='recording'>{recordingId}</div> : null,
}));

import { ChallengeBoard } from "./ChallengeBoard";

const playAlong = { youtubeId: "yt" };
const challenge = {
  id: "2026-12",
  songs: [
    { songId: "drive", title: "Drive", artist: "Incubus", votes: 1, playAlong },
    { songId: "hth", title: "Highway to Hell", artist: "AC/DC", votes: 1 },
  ],
} as unknown as Challenge;

const recording = (userId: string, songId: string, at: number) =>
  ({
    id: `${userId}-${songId}`,
    userId,
    userName: userId,
    songId,
    recordingId: `rec-${userId}-${songId}`,
    createdAt: { toMillis: () => at },
  }) as unknown as ChallengeSubmission;

const run = (userId: string, bestAccuracy: number) =>
  ({ userId, userName: userId, userAvatarUrl: null, songId: "drive", bestAccuracy, bestAt: 1 }) as ChallengePlayAlongRun;

const open = (props: Partial<Parameters<typeof ChallengeBoard>[0]> = {}) =>
  render(
    <ChallengeBoard
      challenge={challenge}
      submissions={[recording("nina", "drive", 1), recording("nina", "hth", 2), recording("tobi", "hth", 1)]}
      currentUserId='me'
      userName='Me'
      {...props}
    />,
  );

/** The ranking's rows, not the phone's to-do list. */
const rows = () =>
  [...document.querySelectorAll("ol > li")].map((row) => within(row as HTMLElement));

beforeEach(() => {
  mocks.isLive = true;
  mocks.runs = [run("tobi", 88.2), run("nina", 96.4)];
});
afterEach(cleanup);

describe("ChallengeBoard", () => {
  it("opens on play along, which is also the first choice", () => {
    open();
    const choices = within(screen.getByRole("group", { name: "board.view_label" })).getAllByRole("button");
    expect(choices.map((choice) => choice.textContent)).toEqual(["play_along.button", "board.recordings"]);
    expect(choices[0].getAttribute("aria-pressed")).toBe("true");
    expect(rows()[0].getByText("nina")).toBeTruthy();
    expect(rows()[0].getByText(/96\.4/)).toBeTruthy();
    // Only the song that can be played along to has a column.
    expect(screen.queryByText(/Highway to Hell/)).toBeNull();
  });

  it("starts a play-along from the song's button", () => {
    open();
    fireEvent.click(screen.getAllByRole("button", { name: "play_along.play" })[0]);
    expect(screen.getByTestId("play-along-dialog").textContent).toBe("Drive");
  });

  it("ranks recordings in the other view and opens the one that was clicked", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "board.recordings" }));
    expect(rows()).toHaveLength(2);
    expect(rows()[0].getByText("nina")).toBeTruthy();
    expect(rows()[1].getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "board.watch tobi|Highway to Hell" }));
    expect(screen.getByTestId("recording").textContent).toBe("rec-tobi-hth");
  });

  it("leaves a player without recordings out of the ranking", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "board.recordings" }));
    expect(rows().some((row) => row.queryByText("me"))).toBe(false);
  });

  it("has only recordings on a closed board", () => {
    mocks.isLive = false;
    open();
    expect(screen.queryByRole("group", { name: "board.view_label" })).toBeNull();
    expect(screen.getByRole("button", { name: "board.watch nina|Drive" })).toBeTruthy();
  });

  it("hides a draft from players and shows it to the admin with the setup", () => {
    const drafts = {
      ...challenge,
      songs: challenge.songs.map((song) =>
        song.playAlong ? { ...song, playAlong: { ...song.playAlong, draft: true } } : song,
      ),
    };
    open({ challenge: drafts });
    expect(screen.queryByRole("group", { name: "board.view_label" })).toBeNull();
    expect(screen.queryByTestId("admin-drive")).toBeNull();
    cleanup();

    open({ challenge: drafts, isAdmin: true });
    expect(screen.getAllByRole("button", { name: "play_along.play" }).length).toBeGreaterThan(0);
    // Songs not set up yet need the controls the most.
    expect(screen.getByTestId("admin-hth")).toBeTruthy();
  });
});
