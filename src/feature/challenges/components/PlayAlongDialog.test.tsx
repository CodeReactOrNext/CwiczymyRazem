// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ChallengePlayAlongRun, ChallengeSong } from "feature/challenges/types/challenge.types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, parseTabFile, findMatchingTrack, store } = vi.hoisted(() => ({
  push: vi.fn(),
  parseTabFile: vi.fn(),
  findMatchingTrack: vi.fn(),
  store: { file: null as unknown, setFile: vi.fn() },
}));

vi.mock("next/router", () => ({ useRouter: () => ({ push }) }));
vi.mock("hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));
vi.mock("hooks/useTranslation", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${Object.values(values).join("|")}` : key,
  }),
}));
vi.mock("components/Mascot/Kostek", () => ({
  KostekSays: ({ text, mood }: { text: string; mood: string }) => (
    <p data-testid='kostek' data-mood={mood}>
      {text}
    </p>
  ),
}));
vi.mock("feature/songs/components/SongRow/SongRow", () => ({ SongThumb: () => null }));
vi.mock("feature/songs/services/gp5Parser.service", () => ({ GP_EXTENSIONS: [".gp"] }));
vi.mock("feature/songs/services/tabFile.service", () => ({ parseTabFile }));
vi.mock("feature/challenges/utils/tabFingerprint", () => ({
  findMatchingTrack,
  tabFingerprint: () => "print",
}));
vi.mock("feature/challenges/services/playAlong.service", () => ({
  usePlayAlongStore: Object.assign((select: (state: typeof store) => unknown) => select(store), {
    getState: () => store,
  }),
}));

import { PlayAlongDialog } from "./PlayAlongDialog";

const TAB_URL = "https://tabs.ultimate-guitar.com/tab/acdc/highway-to-hell-guitar-pro-1";
const song = {
  songId: "hth",
  title: "Highway to Hell",
  artist: "AC/DC",
  votes: 0,
  playAlong: { youtubeId: "yt", tabUrl: TAB_URL, trackIndex: 0, trackName: "Guitar", fingerprint: "print" },
} as unknown as ChallengeSong;

const open = (props: Partial<Parameters<typeof PlayAlongDialog>[0]> = {}) =>
  render(
    <PlayAlongDialog
      challengeId='2026-12'
      song={song}
      myRun={null}
      myPlace={null}
      playerCount={0}
      onOpenRanking={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  );

const kostek = () => screen.getByTestId("kostek").textContent;
const startKey = () => screen.getByRole<HTMLButtonElement>("button", { name: "play_along.start" });
const drop = (name = "tab.gp") =>
  fireEvent.drop(screen.getByText("play_along.drop_here"), {
    dataTransfer: { files: [new File(["x"], name)], types: ["Files"] },
  });

describe("PlayAlongDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.file = null;
    parseTabFile.mockResolvedValue({ tracks: [{ measures: [] }] });
    findMatchingTrack.mockReturnValue(0);
  });
  afterEach(cleanup);

  it("links the exact tab and waits for its file", () => {
    open();
    expect(screen.getByRole("link", { name: "play_along.open_ug" }).getAttribute("href")).toBe(TAB_URL);
    expect(screen.getByTestId("kostek").dataset.mood).toBe("lawyer");
    expect(kostek()).toBe("play_along.kostek");
    expect(startKey().disabled).toBe(true);
  });

  it("starts the run with the matching file", async () => {
    const onClose = vi.fn();
    open({ onClose });
    drop("Highway to Hell.gp");
    expect(await screen.findByText("play_along.change")).toBeTruthy();
    expect(screen.getByText("Highway to Hell.gp")).toBeTruthy();
    expect(kostek()).toBe("play_along.kostek_match");

    fireEvent.click(startKey());
    expect(store.setFile).toHaveBeenCalledWith(
      expect.objectContaining({ challengeId: "2026-12", songId: "hth", trackIndex: 0, fingerprint: "print" }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/practice/challenge/hth");
  });

  it("objects to another version of the tab", async () => {
    findMatchingTrack.mockReturnValue(-1);
    open();
    drop();
    expect(await screen.findByText("play_along.drop_again")).toBeTruthy();
    expect(kostek()).toBe("play_along.kostek_mismatch");
    expect(startKey().disabled).toBe(true);
  });

  it("objects to a file it can't read", async () => {
    parseTabFile.mockRejectedValue(new Error("not a tab"));
    open();
    drop();
    expect(await screen.findByText("play_along.drop_again")).toBeTruthy();
    expect(kostek()).toBe("play_along.kostek_unreadable");
  });

  it("is ready at once when the file was picked earlier this visit", () => {
    store.file = {
      challengeId: "2026-12",
      songId: "hth",
      file: new File(["x"], "kept.gp"),
      trackIndex: 0,
      fingerprint: "print",
    };
    open();
    expect(screen.getByText("kept.gp")).toBeTruthy();
    expect(startKey().disabled).toBe(false);
  });

  it("puts the player's place on the ranking key", () => {
    open({ myRun: { bestAccuracy: 91.44 } as ChallengePlayAlongRun, myPlace: 2, playerCount: 6 });
    expect(screen.getByRole("button", { name: "play_along.your_place 2|6|91.4" })).toBeTruthy();
  });
});
