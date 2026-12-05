// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { oneStringBackingExercise } from "feature/exercisePlan/data/exerises/oneStringBacking/oneStringBacking";
import type { JamTrack } from "feature/jamRoom/types/jam.types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionUIProvider } from "../contexts/SessionUIContext";
import { MobileExerciseContent } from "./MobileExerciseContent";

const jamTracks = vi.hoisted(() => ({ current: [] as JamTrack[] }));

vi.mock("feature/jamRoom/hooks/usePlayableJamTracks", () => ({
  usePlayableJamTracks: () => jamTracks.current,
}));
vi.mock("feature/jamRoom/components/JamBand", () => ({
  JamBand: () => <span data-testid='jam-band' />,
}));
vi.mock("posthog-js", () => ({ default: { capture: vi.fn() } }));

afterEach(() => {
  cleanup();
  jamTracks.current = [];
});

const renderBackingExercise = () =>
  render(
    <SessionUIProvider>
      <MobileExerciseContent
        currentExercise={oneStringBackingExercise}
        metronome={{ bpm: 80, isPlaying: false }}
        isPlaying={false}
        isListening={false}
        tabResetKey={0}
        setVideoDuration={vi.fn()}
        setTimerTime={vi.fn()}
        startTimer={vi.fn()}
        stopTimer={vi.fn()}
        onVideoEnd={vi.fn()}
        onPlayRiddle={vi.fn()}
      />
    </SessionUIProvider>,
  );

const track = (over: Partial<JamTrack>): JamTrack => ({
  id: "jt_band",
  name: "Slow blues in A",
  source: "generate",
  bars: ["A7", "D7"],
  bpm: 80,
  done: [],
  createdAt: 1,
  ...over,
});

describe("MobileExerciseContent", () => {
  it("shows the backing-track picker for an improv exercise with nothing else to show", () => {
    renderBackingExercise();
    expect(screen.getByRole("button")).toBeTruthy();
  });

  it("plays a picked Jam Room band in the session", () => {
    jamTracks.current = [track({})];
    renderBackingExercise();

    fireEvent.click(screen.getByRole("button", { name: /Slow blues in A/ }));

    expect(screen.getByTestId("jam-band")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop the band" }));
    expect(screen.queryByTestId("jam-band")).toBeNull();
  });

  it("plays a picked Jam Room video in the session's video player", () => {
    jamTracks.current = [track({ id: "jt_video", name: "Funk jam", source: "youtube", bars: [], youtubeId: "abc123" })];
    const { container } = renderBackingExercise();

    fireEvent.click(screen.getByRole("button", { name: /Funk jam/ }));

    expect(container.querySelector("iframe")?.getAttribute("src")).toContain("/embed/abc123");
  });
});
