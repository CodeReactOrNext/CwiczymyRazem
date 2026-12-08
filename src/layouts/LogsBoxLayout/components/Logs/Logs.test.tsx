// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "assets/components/ui/tooltip";
import type {
  FirebaseLogsDonationInterface,
  FirebaseLogsDuelResultInterface,
  FirebaseLogsDuelWaitingInterface,
  FirebaseLogsGuildLevelInterface,
  FirebaseLogsInterface,
  FirebaseLogsRecordingsInterface,
  FirebaseLogsTopPlayersInterface,
} from "feature/logs/types/logs.type";
import { afterEach, describe, expect, it, vi } from "vitest";

import Logs from "./Logs";

vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// Everything the feed looks up about players over the network: nobody wears or backs anything.
vi.mock("components/OnlineUsers/OnlineUsers", () => ({
  OnlineUsers: () => null,
}));
vi.mock("feature/logsBox/components/CommunityHighlights", () => ({
  CommunityHighlights: () => null,
}));
vi.mock("components/UserTooltip/UserTooltip", () => ({
  UserTooltip: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("feature/cosmetics/hooks/useCosmetics", () => ({
  useEquippedCosmetics: () => () => ({}),
}));
vi.mock("feature/supportTeam/hooks/useSupportTeam", () => ({
  useSupportTeam: () => ({
    members: [],
    isLoading: false,
    isSupport: () => false,
    getSupportMember: () => undefined,
  }),
}));
vi.mock("feature/songs/hooks/useSongTiers", () => ({
  useSongTiers: () => ({
    covered: { avgDifficulty: 5, coverUrl: "https://covers.test/one.jpg" },
    bare: { avgDifficulty: 5 },
  }),
}));
vi.mock("feature/recordings/components/RecordingViewModal", () => ({
  RecordingViewModal: () => null,
}));
vi.mock("feature/aiCoach/view/RoadmapView/components/LessonPracticeModal", () => ({
  default: () => null,
}));
vi.mock("feature/exercisePlan/components/EarTrainingLeaderboardDialog", () => ({
  EarTrainingLeaderboardDialog: () => null,
}));

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const run = (
  id: string,
  minutes: number,
  overrides: Partial<FirebaseLogsInterface> = {},
): FirebaseLogsInterface =>
  ({
    id,
    uid: "player",
    userName: "Cookie",
    avatarUrl: null,
    data: minutesAgo(minutes),
    timestamp: minutesAgo(minutes),
    newAchievements: [],
    newLevel: { isNewLevel: false, level: 3 },
    points: 12,
    timeSumary: {
      techniqueTime: 120_000,
      theoryTime: 0,
      hearingTime: 0,
      creativityTime: 0,
      sumTime: 120_000,
    },
    exerciseTitle: "My own drill",
    micPerformance: { score: 12345, accuracy: 97, bpm: 60, rank: 4 },
    ...overrides,
  }) as FirebaseLogsInterface;

const donation = (
  overrides: Partial<FirebaseLogsDonationInterface> = {},
): FirebaseLogsDonationInterface => ({
  id: "donation",
  type: "donation_received",
  data: minutesAgo(5),
  timestamp: minutesAgo(5),
  amount: 5,
  kind: "one_off",
  supporterName: "Erric",
  ...overrides,
});

const renderFeed = (logs: React.ComponentProps<typeof Logs>["logs"]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <Logs logs={logs} currentUserId='me' />
      </TooltipProvider>
    </QueryClientProvider>,
  );

describe("activity feed", () => {
  afterEach(cleanup);

  it("gives up the points column of a full run table on phones and sums it by the count", () => {
    renderFeed([run("b", 2), run("a", 6, { points: 30 })]);

    const table = screen.getByRole("table");
    const headers = within(table).getAllByRole("columnheader");
    expect(headers).toHaveLength(6);
    expect(headers[0].className).toContain("hidden sm:table-cell");
    expect(headers.slice(1).every((th) => !/\bhidden\b/.test(th.className))).toBe(
      true,
    );

    const sum = screen.getByText("42");
    expect(sum.className).toContain("sm:hidden");
    // English keeps the browser's own region, so the separator depends on the machine.
    expect(within(table).getAllByText(/^12\D345$/)).toHaveLength(2);
  });

  it("keeps the points column when the table has room for it", () => {
    renderFeed([
      run("b", 2, { micPerformance: undefined }),
      run("a", 6, { micPerformance: undefined, points: 30 }),
    ]);

    const headers = screen.getAllByRole("columnheader");
    expect(headers).toHaveLength(2);
    expect(headers[0].className).not.toMatch(/\bhidden\b/);
    expect(screen.queryByText("42")).toBeNull();
  });

  it("shows a donation with an account as that player's card", () => {
    renderFeed([donation({ uid: "erric", userName: "erric" })]);

    expect(
      screen.getByRole("heading", { name: "bought Riff Quest a $5 coffee" }),
    ).toBeTruthy();
    expect(screen.getByText("erric").closest("a")?.getAttribute("href")).toContain(
      "erric",
    );
    expect(screen.getByRole("button", { name: /erric/i })).toBeTruthy();
  });

  it("announces a donation with no account by name, with nobody to motivate", () => {
    renderFeed([donation()]);

    expect(screen.getByRole("heading", { name: /Erric/ })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a practiced song's cover beside its numbers, and no empty square without one", () => {
    const song = (songId: string) => ({
      exerciseTitle: "Song: Metallica - One",
      micPerformance: undefined,
      songId,
      songTitle: "One",
      songArtist: "Metallica",
    });
    const { container, unmount } = renderFeed([run("a", 2, song("covered"))]);
    expect(
      container.querySelector("img[src='https://covers.test/one.jpg']"),
    ).toBeTruthy();
    unmount();

    renderFeed([run("a", 2, song("bare"))]);
    expect(screen.getByRole("link", { name: /Metallica - One/ })).toBeTruthy();
    expect(document.querySelector("svg.lucide-music")).toBeNull();
  });

  it("lists the songs of a longer session as tiles and folds the rest", () => {
    const songs = Array.from({ length: 10 }, (_, index) => ({
      songId: `song-${index}`,
      songTitle: `Title ${index}`,
      songArtist: "Artist",
      timeMs: 60_000,
    }));
    renderFeed([
      run("a", 2, {
        exerciseTitle: undefined,
        micPerformance: undefined,
        songs: songs as unknown as FirebaseLogsInterface["songs"],
      }),
    ]);

    expect(screen.getByText("10 songs")).toBeTruthy();
    expect(screen.getAllByText(/^Title \d$/)).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(screen.getAllByText(/^Title \d$/)).toHaveLength(10);
  });

  it("gives a YouTube recording its thumbnail, and a link without one just the sentence", () => {
    const recording = (videoUrl: string): FirebaseLogsRecordingsInterface => ({
      id: "rec",
      type: "recording_added",
      uid: "player",
      userName: "Cookie",
      avatarUrl: null,
      data: minutesAgo(3),
      timestamp: minutesAgo(3),
      recordingTitle: "First take",
      recordingDescription: "",
      recordingId: "rec-1",
      videoUrl,
    });
    const { container, unmount } = renderFeed([
      recording("https://youtu.be/dQw4w9WgXcQ"),
    ]);
    expect(container.querySelector("img[src*='dQw4w9WgXcQ']")).toBeTruthy();
    unmount();

    const other = renderFeed([recording("https://www.instagram.com/reel/abc/")]);
    expect(screen.getByRole("button", { name: /First take/ })).toBeTruthy();
    expect(other.container.querySelector("img[src*='ytimg']")).toBeNull();
  });

  it("says a score is a new best, and shows a podium place as its medal", () => {
    renderFeed([
      run("a", 2, {
        micPerformance: { score: 900, accuracy: 97, bpm: 60, rank: 2 },
        exerciseRecords: {
          micHighScore: {
            exerciseTitle: "My own drill",
            score: 900,
            accuracy: 97,
            previousScore: 700,
          },
        },
      }),
    ]);

    expect(screen.getByText("New best")).toBeTruthy();
    expect(screen.getByText("2").className).toContain("bg-zinc-300");
    expect(screen.queryByText("#2")).toBeNull();
  });

  it("puts a new level, a streak and achievements in one row of tiles", () => {
    renderFeed([
      run("a", 2, {
        newLevel: { isNewLevel: true, level: 24 },
        streakMilestone: 100,
        newAchievements: [
          "fire",
          "gone_from_catalog",
        ] as FirebaseLogsInterface["newAchievements"],
      }),
    ]);

    const tiles = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "24New level",
      "100Days in a row",
      "Guitar PowerAchievement",
    ]);
  });

  it("sets a duel as a match score with the rating it moved", () => {
    const duel: FirebaseLogsDuelResultInterface = {
      id: "duel",
      type: "duel_result",
      data: minutesAgo(5),
      timestamp: minutesAgo(5),
      kind: "win",
      exerciseTitle: "Spider Walk",
      players: [
        { userId: "a", displayName: "Cookie", avatar: "", bestScore: 820, ratingBefore: 1000, ratingAfter: 1014 },
        { userId: "b", displayName: "Erric", avatar: "", bestScore: 750, ratingBefore: 1000, ratingAfter: 986 },
      ],
    } as FirebaseLogsDuelResultInterface;
    const { unmount } = renderFeed([duel]);

    expect(screen.getByRole("heading", { name: "Cookie beat Erric" })).toBeTruthy();
    expect(screen.getByText("820").parentElement?.textContent).toBe("820:750");
    expect(screen.getByText("+14")).toBeTruthy();
    unmount();

    renderFeed([{ ...duel, friendly: true }]);
    expect(screen.queryByText("+14")).toBeNull();
  });

  it("names the season in the app's language and gives the points a plain unit", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("pl-PL");
    renderFeed([
      {
        id: "top",
        type: "top_players_update",
        data: "2026-12-09T12:00:00.000Z",
        timestamp: "2026-12-09T12:00:00.000Z",
        message: "",
        daysLeftInSeason: 22,
        topPlayers: [{ uid: "a", displayName: "Cookie", points: 950, level: 3 }],
      } as unknown as FirebaseLogsTopPlayersInterface,
    ]);

    expect(screen.getByText("December 2026, 22 days left")).toBeTruthy();
    expect(screen.getByText("950").parentElement?.textContent).toBe("950pts");
    vi.restoreAllMocks();
  });

  it("gives cards without a player a title, a time and their one action", () => {
    renderFeed([
      {
        id: "waiting",
        type: "duel_waiting",
        data: minutesAgo(12),
        timestamp: minutesAgo(12),
        expiresAt: Date.now() + 3_600_000,
        league: "medium",
      } as unknown as FirebaseLogsDuelWaitingInterface,
      {
        id: "guild",
        type: "guild_level_up",
        data: minutesAgo(30),
        timestamp: minutesAgo(30),
        guildName: "Six String Society",
        level: 12,
        quests: ["Play 10 songs", "Practice 20 hours"],
        questsCleared: 3,
      } as unknown as FirebaseLogsGuildLevelInterface,
    ]);

    expect(
      screen.getByRole("link", { name: "Join the duel" }).getAttribute("href"),
    ).toBe("/duels");
    expect(screen.getByText("12 min. ago")).toBeTruthy();
    expect(
      screen.getByText("Play 10 songs, Practice 20 hours").parentElement?.textContent,
    ).toBe("Cleared Play 10 songs, Practice 20 hours and 1 more");
  });
});
