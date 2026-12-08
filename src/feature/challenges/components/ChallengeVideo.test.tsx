// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { VideoRunPanel } from "feature/exercisePlan/views/PracticeSession/components/VideoRunPanel";
import { useStageModeStore } from "feature/exercisePlan/views/PracticeSession/stage/stageModeStore";
import { stageVideoLayout } from "feature/exercisePlan/views/PracticeSession/stage/stageVideoLayout";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mounts = vi.fn();
const playerProps = vi.fn();
vi.mock("react-youtube", () => ({
  default: function FakeYouTube(props: Record<string, unknown>) {
    useEffect(() => mounts(), []);
    playerProps(props);
    return <div data-testid='player' />;
  },
}));
vi.mock("components/AppAudio/YouTubeBridgeNote", () => ({ YouTubeBridgeNote: () => null }));
vi.mock("hooks/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { ChallengeVideo } from "./ChallengeVideo";

const noPlayer = () => undefined;

/** The session as far as the video goes: its place in the view, and the player put into it from above. */
const Session = ({ stage }: { stage: boolean }) => {
  const videoHost = useStageModeStore((s) => s.videoHost);
  return (
    <>
      <VideoRunPanel stage={stage} keys={<button type='button'>Leaderboard</button>} guide={<p>Count in</p>} />
      {videoHost && createPortal(<ChallengeVideo videoId='abc' onPlayer={noPlayer} />, videoHost)}
    </>
  );
};

describe("the video of a play-along run", () => {
  beforeEach(() => {
    mounts.mockClear();
    playerProps.mockClear();
    useStageModeStore.setState({ on: false, hasVideo: false, isVideoStarting: false });
  });
  afterEach(cleanup);

  it("is one and the same player in the session, on the stage and back", () => {
    const { rerender } = render(<Session stage={false} />);
    const player = screen.getByTestId("player");
    const host = screen.getByTestId("video-host");
    expect(host.contains(player)).toBe(true);
    expect(host.className).not.toContain("fixed");
    expect(screen.getByText("Count in")).toBeTruthy();

    rerender(<Session stage />);
    const { video } = stageVideoLayout(window.innerWidth, window.innerHeight, false);
    expect(host.className).toContain("fixed");
    expect(host.style.width).toBe(`${video.width}px`);
    expect(host.style.top).toBe(`${video.top}px`);
    // The stage has its own keys and no guide.
    expect(screen.queryByText("Leaderboard")).toBeNull();
    expect(screen.queryByText("Count in")).toBeNull();

    rerender(<Session stage={false} />);
    expect(host.className).not.toContain("fixed");
    expect(host.style.width).toBe("");
    expect(screen.getByTestId("video-host")).toBe(host);
    // An iframe whose element moved would load again, and the run lose its music.
    expect(host.contains(player)).toBe(true);
    expect(screen.getByTestId("player")).toBe(player);
    expect(mounts).toHaveBeenCalledOnce();
    expect(new Set(playerProps.mock.calls.map(([props]) => props.opts)).size).toBe(1);
  });

  it("leaves the player whole and working, as YouTube asks", () => {
    const { rerender } = render(<Session stage={false} />);
    for (const stage of [false, true]) {
      rerender(<Session stage={stage} />);
      // Clicks reach it, and nothing cuts its corners.
      for (const box of [screen.getByTestId("video-host"), screen.getByTestId("player").parentElement!]) {
        expect(box.className).not.toMatch(/pointer-events-none|overflow-hidden|rounded/);
      }
    }
    expect(playerProps.mock.calls[0][0].opts.playerVars).not.toHaveProperty("controls", 0);
  });

  it("says why the tab waits", () => {
    render(<Session stage={false} />);
    expect(screen.queryByText("tab.video_starting")).toBeNull();
    act(() => useStageModeStore.getState().setVideoStarting(true));
    expect(screen.getByText("tab.video_starting")).toBeTruthy();
  });

  it("offers the stage a video only while it is there", () => {
    const { unmount } = render(<Session stage={false} />);
    expect(useStageModeStore.getState().hasVideo).toBe(true);
    unmount();
    expect(useStageModeStore.getState().hasVideo).toBe(false);
    expect(useStageModeStore.getState().videoHost).toBeNull();
  });
});
